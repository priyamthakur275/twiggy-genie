import express, { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { streamText, type LanguageModel } from "ai";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  detectSpeechLanguage,
  isGuestEmail,
  MAX_SPEAK_CHARS,
  normalizeTextForSpeech,
  trimSpeechText,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { auditEvents, users } from "../db/schema.js";
import type { AppEnv } from "../config/env.js";
import { createRequireAuth } from "../middleware/auth.js";
import { visitorKey } from "../middleware/visitor.js";
import { classifyModelError, resolveLanguageModel } from "../agent/provider.js";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB
const TTS_TIMEOUT_MS = 15_000;
const TTS_MODEL = "gemini-2.5-flash-preview-tts";
const TTS_VOICE = "Aoede"; // Warm, natural female prebuilt Gemini voice
const TTS_CACHE_MAX_ENTRIES = 64;
const GUEST_MAX_AI_MESSAGES = 40;
const CHAT_AI_TURN_EVENT = "CHAT_AI_TURN";
const VOICE_CLIP_EVENT = "VOICE_CLIP";

interface CachedTtsAudio {
  buffer: Buffer;
  mime: string;
}

function ttsCacheKey(lang: "en-IN" | "hi-IN", text: string): string {
  return `${lang}:${text.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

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

const SpeakBodySchema = z.object({
  text: z.string().trim().min(1, "Text is required.").max(4000, "Text is too long."),
  lang: z.enum(["en-IN", "hi-IN"]).optional().default("en-IN"),
});

function baseMimeType(contentType: string | undefined): string {
  return (contentType ?? "").split(";")[0]!.trim().toLowerCase();
}

function normalizeMime(mime: string): string {
  if (mime === "audio/x-wav") return "audio/wav";
  if (mime === "audio/mp3") return "audio/mpeg";
  if (mime === "audio/x-m4a") return "audio/mp4";
  return mime;
}

/** Strips markdown, URLs, emojis, IDs, order codes, and converts ₹ / Rs. prices into natural spoken form. */
export function cleanTextForSpeech(text: string, lang: "en-IN" | "hi-IN"): string {
  return normalizeTextForSpeech(text, lang);
}

/** Wraps raw 16-bit signed little-endian PCM bytes into a playable RIFF/WAVE buffer. */
export function pcm16ToWav(pcm: Buffer, sampleRate = 24_000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function parsePcmParams(mimeType: string): { sampleRate: number; channels: number } {
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const chanMatch = mimeType.match(/channels=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24_000;
  const channels = chanMatch ? Number(chanMatch[1]) : 1;
  return {
    sampleRate: Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 24_000,
    channels: Number.isFinite(channels) && channels >= 1 && channels <= 2 ? channels : 1,
  };
}

/**
 * Lets a guest turn a clip into text while they have an AI message left. The message itself is counted by /api/chat,
 * so a spoken one counts once. Clips have a cap of their own, because each clip uses the AI even if nothing is sent.
 */
async function reserveGuestClip(db: DbClient, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    for (const eventType of [CHAT_AI_TURN_EVENT, VOICE_CLIP_EVENT]) {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(auditEvents)
        .where(and(eq(auditEvents.userId, userId), eq(auditEvents.eventType, eventType)));
      if ((row?.count ?? 0) >= GUEST_MAX_AI_MESSAGES) return false;
    }
    await tx.insert(auditEvents).values({
      userId,
      eventType: VOICE_CLIP_EVENT,
      severity: "info",
      source: "agent",
      details: {},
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

async function fetchTtsWithRetry(
  url: string,
  body: string,
  retryDelayMs: number
): Promise<Response> {
  const send = () =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    });

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const upstream = await send();
      if (upstream.ok || upstream.status < 500 || attempt === 1) {
        return upstream;
      }
      await sleep(retryDelayMs);
    } catch (err) {
      lastError = err;
      if (attempt === 1) throw err;
      await sleep(retryDelayMs);
    }
  }
  throw lastError ?? new Error("TTS request failed");
}

export function createVoiceRouter(
  db: DbClient,
  appEnv: AppEnv,
  modelOverride?: LanguageModel
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const ttsCache = new Map<string, CachedTtsAudio>();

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
      const allowed = await reserveGuestClip(db, req.auth!.userId);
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
      const languageHint =
        parsedLang.data === "hi-IN"
          ? "Hindi written strictly in Devanagari script. Do not translate or change the meaning."
          : "English. Do not translate or change the meaning.";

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

  /**
   * POST /api/voice/speak
   * Synthesizes a warm, natural female voice (Gemini native TTS, voice "Aoede")
   * for English, Hindi, or Hinglish text (max 480 chars). Uses a 64-entry LRU
   * in-memory cache keyed by normalized spoken text so repeated replies never
   * burn the 10-request/day Gemini TTS free-tier quota. Retries once with a
   * short backoff on transient 5xx/network hiccups; returns 503 cleanly on
   * missing key, timeout (15s), 429 quota, or provider error so the client
   * falls back smoothly to ranked female Web Speech API.
   */
  router.post(
    "/voice/speak",
    requireAuth,
    userLimiter,
    ipAiLimiter,
    dailyAiLimiter,
    async (req, res) => {
      const parsed = SpeakBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Provide text (1–500 characters) and optional lang (en-IN or hi-IN).",
        });
        return;
      }

      const spokenLang = detectSpeechLanguage(parsed.data.text);
      const cleaned = trimSpeechText(cleanTextForSpeech(parsed.data.text, spokenLang), MAX_SPEAK_CHARS);
      if (!cleaned) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "No speakable text found after cleaning formatting.",
        });
        return;
      }

      const apiKey =
        appEnv.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        "";
      if (!apiKey || appEnv.AI_PROVIDER !== "google") {
        res.status(503).json({
          error: "TTS_UNAVAILABLE",
          fallback: true,
          message: "Neural voice is not configured on this server.",
        });
        return;
      }

      const cacheKey = ttsCacheKey(spokenLang, cleaned);
      const cached = ttsCache.get(cacheKey);
      if (cached) {
        ttsCache.delete(cacheKey);
        ttsCache.set(cacheKey, cached);
        res.setHeader("Content-Type", cached.mime);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Voice-Provider", "gemini-tts");
        res.setHeader("X-Voice-Cache", "hit");
        res.status(200).send(cached.buffer);
        return;
      }

      try {
        const retryDelayMs = appEnv.NODE_ENV === "test" ? 10 : 300;
        const upstream = await fetchTtsWithRetry(
          `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
          JSON.stringify({
            contents: [{ parts: [{ text: cleaned }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: TTS_VOICE },
                },
              },
            },
          }),
          retryDelayMs
        );

        if (!upstream.ok) {
          res.status(503).json({
            error: "TTS_UNAVAILABLE",
            fallback: true,
            message: "Neural voice is temporarily unavailable.",
          });
          return;
        }

        const payload = (await upstream.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                inlineData?: { data?: string; mimeType?: string };
              }>;
            };
          }>;
        };

        const inline = payload.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (!inline?.data) {
          res.status(503).json({
            error: "TTS_UNAVAILABLE",
            fallback: true,
            message: "Neural voice returned no audio.",
          });
          return;
        }

        const rawBytes = Buffer.from(inline.data, "base64");
        if (rawBytes.length === 0) {
          res.status(503).json({
            error: "TTS_UNAVAILABLE",
            fallback: true,
            message: "Neural voice returned empty audio.",
          });
          return;
        }

        const mime = (inline.mimeType ?? "audio/wav").toLowerCase();
        let outBuffer: Buffer;
        let outMime: string;
        if (mime.includes("mpeg") || mime.includes("mp3")) {
          outBuffer = rawBytes;
          outMime = "audio/mpeg";
        } else if (mime.includes("wav")) {
          outBuffer = rawBytes;
          outMime = "audio/wav";
        } else {
          const { sampleRate, channels } = parsePcmParams(mime);
          outBuffer = pcm16ToWav(rawBytes, sampleRate, channels);
          outMime = "audio/wav";
        }

        ttsCache.set(cacheKey, { buffer: outBuffer, mime: outMime });
        if (ttsCache.size > TTS_CACHE_MAX_ENTRIES) {
          const oldestKey = ttsCache.keys().next().value;
          if (oldestKey !== undefined) ttsCache.delete(oldestKey);
        }

        res.setHeader("Content-Type", outMime);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Voice-Provider", "gemini-tts");
        res.setHeader("X-Voice-Cache", "miss");
        res.status(200).send(outBuffer);
      } catch {
        res.status(503).json({
          error: "TTS_UNAVAILABLE",
          fallback: true,
          message: "Neural voice is temporarily unavailable.",
        });
      }
    }
  );

  return router;
}
