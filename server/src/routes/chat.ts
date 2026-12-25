import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { isGuestEmail } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { auditEvents, chatSessions, users } from "../db/schema.js";
import type { AppEnv } from "../config/env.js";
import { createRequireAuth, extractBearerToken } from "../middleware/auth.js";
import { visitorKey } from "../middleware/visitor.js";
import { matchQuickRequest } from "../agent/quick.js";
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
const GUEST_MAX_AI_MESSAGES = 40;
const CHAT_AI_TURN_EVENT = "CHAT_AI_TURN";

/** True when a validated chat request will call an AI model (excludes quick replies and the Place order button). */
function callsAi(req: import("express").Request): boolean {
  const body = req.body as z.infer<typeof ChatRequestSchema> | undefined;
  if (!body || body.confirmation_id) return false;
  return !matchQuickRequest(body.message);
}

/** Test accounts may send messages quickly, but the daily limit still counts them. */
function countsTowardAiLimit(req: import("express").Request): boolean {
  return !req.auth?.user.is_eval_user && callsAi(req);
}

/** Atomically reserves one of a guest's 40 total AI messages. Survives restarts and deleted chats. */
async function consumeGuestAiTurn(db: DbClient, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(auditEvents)
      .where(and(eq(auditEvents.userId, userId), eq(auditEvents.eventType, CHAT_AI_TURN_EVENT)));
    if ((row?.count ?? 0) >= GUEST_MAX_AI_MESSAGES) return false;
    await tx.insert(auditEvents).values({
      userId,
      eventType: CHAT_AI_TURN_EVENT,
      severity: "info",
      source: "agent",
      details: {},
    });
    return true;
  });
}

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

  // Second limit by network address so making new accounts cannot use up the day's AI quota.
  const ipAiLimiter = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 10 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !countsTowardAiLimit(req),
    message: {
      error: "RATE_LIMITED",
      message:
        "Too many AI chat messages from this address in 10 minutes. Please wait a while and try again — menus, search and the cart still work.",
    },
  });

  // The free quota is a few hundred replies a day for everybody, so no address may use most of it.
  const dailyAiLimiter = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 24 * 60 * 60 * 1000,
    max: appEnv.AI_DAILY_LIMIT_PER_ADDRESS,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !callsAi(req),
    message: {
      error: "RATE_LIMITED",
      message:
        "This address has used its AI chat messages for today. Please try again tomorrow. Menus, search and the cart still work.",
    },
  });

  const validateChatRequest: RequestHandler = async (req, res, next) => {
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
      // Overwrite with trimmed/validated fields so later limiters see the exact values.
      req.body = parsed.data;

      // Check session ownership BEFORE rate-limiting AI quota or switching to text/event-stream.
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
      next();
    } catch (err) {
      next(err);
    }
  };

  const guestAiLimit: RequestHandler = async (req, res, next) => {
    try {
      if (!countsTowardAiLimit(req) || !isGuestEmail(req.auth!.user.email)) {
        next();
        return;
      }
      const allowed = await consumeGuestAiTurn(db, req.auth!.userId);
      if (!allowed) {
        res.status(429).json({
          error: "GUEST_AI_LIMIT",
          message:
            "You have used all 40 guest AI messages. Create a free account to keep chatting — menus, search and the cart still work.",
        });
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };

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
  router.post("/chat", requireAuth, chatLimiter, validateChatRequest, ipAiLimiter, dailyAiLimiter, guestAiLimit, async (req, res, next) => {
    try {
      const data = req.body as z.infer<typeof ChatRequestSchema>;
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
        message: data.message,
        sessionId: data.session_id,
        confirmationId: data.confirmation_id,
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
