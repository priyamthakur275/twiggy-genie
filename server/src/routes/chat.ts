import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import type { DbClient } from "../db/index.js";
import { chatSessions } from "../db/schema.js";
import type { AppEnv } from "../config/env.js";
import { createRequireAuth, extractBearerToken } from "../middleware/auth.js";
import {
  deleteChatSessionForUser,
  getChatSessionForUser,
  listChatSessionsForUser,
  runGenieTurn,
  type ChatSseEvent,
} from "../agent/service.js";

const ChatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(2000, "Message must be 2,000 characters or fewer."),
  session_id: z.string().uuid("Invalid session_id format.").optional(),
  /** From the button under an order summary. The order is placed by the same MCP tool, without the AI. */
  confirmation_id: z.string().trim().min(1).max(100).optional(),
});

const UuidParamSchema = z.string().uuid();

export interface ChatRouterOptions {
  modelOverride?: LanguageModel;
  mcpUrl?: string;
  maxSteps?: number;
}

export function createChatRouter(
  db: DbClient,
  appEnv: AppEnv,
  options: ChatRouterOptions = {}
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  const chatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.auth?.userId ?? "anonymous",
    message: {
      error: "RATE_LIMITED",
      message: "Too many chat messages. Please wait a minute and try again.",
    },
  });

  router.get("/chat/sessions", requireAuth, async (req, res, next) => {
    try {
      const sessions = await listChatSessionsForUser(db, req.auth!.userId);
      res.status(200).json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  router.get("/chat/sessions/:id", requireAuth, async (req, res, next) => {
    try {
      const parsedId = UuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        res.status(404).json({
          error: "SESSION_NOT_FOUND",
          message: "Chat session not found.",
        });
        return;
      }
      const session = await getChatSessionForUser(
        db,
        req.auth!.userId,
        parsedId.data
      );
      res.status(200).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/chat/sessions/:id", requireAuth, async (req, res, next) => {
    try {
      const parsedId = UuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        res.status(404).json({
          error: "SESSION_NOT_FOUND",
          message: "Chat session not found.",
        });
        return;
      }
      await deleteChatSessionForUser(db, req.auth!.userId, parsedId.data);
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/chat (H-10 SSE contract)
   * Events: session, text, tool_call, tool_result, done, error
   */
  router.post("/chat", requireAuth, chatLimiter, async (req, res, next) => {
    try {
      const parsed = ChatRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid chat request.",
          issues: parsed.error.issues,
        });
        return;
      }

      // Check session ownership BEFORE switching to text/event-stream so
      // foreign session_ids return a clean HTTP 404 (H-10).
      if (parsed.data.session_id) {
        const [owned] = await db
          .select({ id: chatSessions.id })
          .from(chatSessions)
          .where(
            and(
              eq(chatSessions.id, parsed.data.session_id),
              eq(chatSessions.userId, req.auth!.userId)
            )
          )
          .limit(1);
        if (!owned) {
          res.status(404).json({
            error: "SESSION_NOT_FOUND",
            message: "Chat session not found.",
          });
          return;
        }
      }

      const rawToken = extractBearerToken(req.headers.authorization);
      if (!rawToken) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Missing bearer token.",
        });
        return;
      }

      // Resolve loopback MCP endpoint (works on ephemeral test ports AND production Render).
      const localPort = req.socket?.localPort || appEnv.PORT;
      const mcpUrl = options.mcpUrl ?? `http://127.0.0.1:${localPort}/mcp`;

      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const emit = (evt: ChatSseEvent) => {
        if (res.writableEnded || res.destroyed) return;
        res.write(`event: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`);
      };

      // Stop pressed, or the page is gone: nobody is reading, so Genie must not act any further.
      const gone = new AbortController();
      res.on("close", () => gone.abort());

      await runGenieTurn({
        db,
        appEnv,
        auth: req.auth!,
        rawToken,
        mcpUrl,
        message: parsed.data.message,
        sessionId: parsed.data.session_id,
        confirmationId: parsed.data.confirmation_id,
        modelOverride: options.modelOverride,
        maxSteps: options.maxSteps,
        emit,
        signal: gone.signal,
      });

      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      } else if (!res.writableEnded) {
        res.write(
          `event: error\ndata: ${JSON.stringify({
            code: "INTERNAL_ERROR",
            message: "The reply stopped halfway. Check your orders before you try again.",
          })}\n\n`
        );
        res.end();
      }
    }
  });

  return router;
}
