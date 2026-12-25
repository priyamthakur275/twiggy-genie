import express, { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { streamText, type LanguageModel } from "ai";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isGuestEmail } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { auditEvents, users } from "../db/schema.js";
import type { AppEnv } from "../config/env.js";
import { createRequireAuth } from "../middleware/auth.js";
import { visitorKey } from "../middleware/visitor.js";
import { classifyModelError, resolveLanguageModel } from "../agent/provider.js";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB
const GUEST_MAX_AI_MESSAGES = 40;
const CHAT_AI_TURN_EVENT = "CHAT_AI_TURN";

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/x-m4a",
  "audio/aac",
]);

const LangSchema = z.enum(["en-IN", "hi-IN"]).default("en-IN");

function baseMimeType(contentType: string | undefined): string {
  return (contentType ?? "").split(";")[0]!.trim().toLowerCase();
}

function normalizeMime(mime: string): string {
  if (mime === "audio/x-wav") return "audio/wav";
  if (mime === "audio/mp3") return "audio/mpeg";
  if (mime === "audio/x-m4a") return "audio/mp4";
  return mime;
}

/** Shares the guest 40-turn AI quota with /api/chat so voice cannot bypass the cap. */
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
      details: { channel: "voice_transcribe" },
    });
    return true;
  });
}

function httpStatusForModelError(code: string): number {
  if (code === "MODEL_QUOTA_EXCEEDED") return 429;
  if (code === "MODEL_BUSY" || code === "MODEL_NOT_CONFIGURED" || code === "MODEL_UNAVAILABLE") return 503;
  if (code === "MODEL_TIMEOUT") return 504;
  return 502;
}

export function createVoiceRouter(
  db: DbClient,
  appEnv: AppEnv,
  modelOverride?: LanguageModel
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  const userLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.auth?.userId ?? "anonymous",
    message: {
      error: "RATE_LIMITED",
      message: "Too many voice requests. Please wait a minute and try again.",
    },
  });

  const ipAiLimiter = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 10 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => Boolean(req.auth?.user.is_eval_user),
    message: {
      error: "RATE_LIMITED",
      message: "Too many AI requests from this address in 10 minutes. Please try again shortly.",
    },
  });

  const dailyAiLimiter = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 24 * 60 * 60 * 1000,
    max: appEnv.AI_DAILY_LIMIT_PER_ADDRESS,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "RATE_LIMITED",
      message: "This address has used its AI messages for today. Please try again tomorrow.",
    },
  });

  const validateContentType: RequestHandler = (req, res, next) => {
    const mime = baseMimeType(req.headers["content-type"]);
    if (!ALLOWED_AUDIO_MIMES.has(mime)) {
      res.status(415).json({
        error: "UNSUPPORTED_MEDIA_TYPE",
        message: "Unsupported audio format. Send audio/webm, audio/mp4, audio/ogg, audio/wav, or audio/mpeg.",
      });
      return;
    }
    const contentLength = Number(req.headers["content-length"] ?? 0);
    if (contentLength > MAX_AUDIO_BYTES) {
      res.status(413).json({
        error: "PAYLOAD_TOO_LARGE",
        message: "Audio clip must be 2 MB or smaller.",
      });
      return;
    }
    next();
  };

  const guestLimit: RequestHandler = async (req, res, next) => {
    try {
      if (req.auth?.user.is_eval_user || !isGuestEmail(req.auth!.user.email)) {
        next();
        return;
      }
      const allowed = await consumeGuestAiTurn(db, req.auth!.userId);
      if (!allowed) {
        res.status(429).json({
          error: "GUEST_AI_LIMIT",
          message: "You have used all 40 guest AI messages. Create a free account to keep using voice.",
        });
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };

  const rawAudio = express.raw({
    type: (req) => ALLOWED_AUDIO_MIMES.has(baseMimeType(req.headers["content-type"])),
    limit: MAX_AUDIO_BYTES,
  });

  /**
   * POST /api/voice/transcribe?lang=en-IN|hi-IN
   * Transcribes a short voice clip (max 2 MB) using the existing Gemini model chain.
   * Never calls any MCP tool and never modifies carts or orders.
   */
  router.post(
    "/voice/transcribe",
    requireAuth,
    validateContentType,
    rawAudio,
    userLimiter,
    ipAiLimiter,
    dailyAiLimiter,
    guestLimit,
    async (req, res) => {
      const langParam = typeof req.query.lang === "string" ? req.query.lang : "en-IN";
      const parsedLang = LangSchema.safeParse(langParam);
      if (!parsedLang.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Query parameter lang must be en-IN or hi-IN.",
        });
        return;
      }

      const audioBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (audioBuffer.length === 0) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Audio clip is empty.",
        });
        return;
      }
      if (audioBuffer.length > MAX_AUDIO_BYTES) {
        res.status(413).json({
          error: "PAYLOAD_TOO_LARGE",
          message: "Audio clip must be 2 MB or smaller.",
        });
        return;
      }

      const mediaType = normalizeMime(baseMimeType(req.headers["content-type"]));
      const languageHint = parsedLang.data === "hi-IN" ? "Hindi (Devanagari script) or Hinglish" : "English (Indian accent) or Hinglish";

      try {
        const model = resolveLanguageModel(appEnv, modelOverride);
        const result = streamText({
          model,
          temperature: 0,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(25_000),
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Transcribe the spoken food order in this audio accurately. Expected language: ${languageHint}. Return ONLY the plain spoken transcript with no quotes, no commentary, and no formatting. If no speech is audible, return an empty string.`,
                },
                {
                  type: "file",
                  data: audioBuffer,
                  mediaType,
                },
              ],
            },
          ],
        });

        let text = "";
        for await (const part of result.fullStream) {
          if (part.type === "error") throw part.error;
          if (part.type === "text-delta") text += part.text;
        }
        const cleaned = text.trim();
        res.status(200).json({ text: cleaned });
      } catch (err) {
        const classified = classifyModelError(err);
        res.status(httpStatusForModelError(classified.code)).json({
          error: classified.code,
          message: classified.message,
        });
      }
    }
  );

  return router;
}
