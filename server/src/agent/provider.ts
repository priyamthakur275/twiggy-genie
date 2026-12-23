import { setTimeout as sleep } from "node:timers/promises";
import { APICallError, wrapLanguageModel, type LanguageModel } from "ai";
import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import type { AppEnv } from "../config/env.js";

export class AgentModelError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "AgentModelError";
  }
}

const BACKUP_CODES = new Set(["MODEL_QUOTA_EXCEEDED", "MODEL_BUSY", "MODEL_TIMEOUT"]);
const OUTPUT_PARTS = new Set(["text-delta", "tool-input-start", "tool-call", "finish"]);
const FIRST_OUTPUT_LIMIT_MS = 10_000;

type StreamOptions = Parameters<LanguageModelV4["doStream"]>[0];

/** Starts a model call and waits for its first words or tool call. Throws if that takes too long. */
async function streamOnceItAnswers(model: LanguageModelV4, params: StreamOptions, limitMs: number) {
  const stop = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let reader: ReadableStreamDefaultReader<LanguageModelV4StreamPart> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stop.abort();
      reject(new AgentModelError("MODEL_TIMEOUT", "The AI model did not start answering in time."));
    }, limitMs);
  });
  const abortSignal = params.abortSignal
    ? AbortSignal.any([params.abortSignal, stop.signal])
    : stop.signal;

  try {
    const result = await Promise.race([model.doStream({ ...params, abortSignal }), tooSlow]);
    reader = result.stream.getReader();
    const held: LanguageModelV4StreamPart[] = [];
    while (true) {
      const { done, value } = await Promise.race([reader.read(), tooSlow]);
      if (done) break;
      if (value.type === "error") throw value.error;
      held.push(value);
      if (OUTPUT_PARTS.has(value.type)) break;
    }
    const activeReader = reader;
    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      start: (out) => held.forEach((part) => out.enqueue(part)),
      pull: async (out) => {
        const { done, value } = await activeReader.read();
        if (done) out.close();
        else out.enqueue(value);
      },
      cancel: (reason) => activeReader.cancel(reason),
    });
    return { ...result, stream };
  } catch (err) {
    stop.abort();
    await reader?.cancel().catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Marks a reply with the model that wrote it, so token use is counted for the right model. */
function withModelName(
  result: Awaited<ReturnType<LanguageModelV4["doStream"]>>,
  modelId: string
) {
  const addName = new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
    start: (out) => out.enqueue({ type: "response-metadata", modelId }),
  });
  return { ...result, stream: result.stream.pipeThrough(addName) };
}

const MAX_TRIES = 3;
const LONGEST_WAIT_MS = 12_000;
const DAILY_QUOTA_REST_MS = 15 * 60 * 1000;
const QUOTA_REST_MS = 20_000;

/** A model, and the time when it may be asked again. Shared, so a used-up quota is not discovered on every call. */
type Resting = Map<string, number>;
const restingModels: Resting = new Map();

/** How long to leave a model alone after a quota error. Google says it in the error. */
export function quotaRestMs(err: unknown): number {
  const text = `${err instanceof Error ? err.message : err} ${APICallError.isInstance(err) ? (err.responseBody ?? "") : ""}`;
  if (/per ?day/i.test(text)) return DAILY_QUOTA_REST_MS;
  const seconds = Number(text.match(/retry in ([\d.]+)s/i)?.[1] ?? text.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1]);
  return seconds > 0 ? Math.ceil(seconds * 1000) + 250 : QUOTA_REST_MS;
}

/**
 * Answers with `main`, and with `backup` when `main` is busy, out of quota or silent for too long.
 * Google counts the free quota per model, so the backup has its own. There are three tries in all.
 * A model that is out of quota rests, and the last try waits for it if the wait is short.
 * It switches only before a model has said or called anything, so nothing can happen twice.
 */
export function withBackup(
  main: LanguageModelV4,
  backup: LanguageModelV4,
  limitMs = FIRST_OUTPUT_LIMIT_MS,
  resting: Resting = new Map()
): LanguageModelV4 {
  const keyOf = (model: LanguageModelV4) => `${model === main ? "main" : "backup"} ${model.modelId}`;
  const restLeft = (model: LanguageModelV4) => Math.max(0, (resting.get(keyOf(model)) ?? 0) - Date.now());

  return wrapLanguageModel({
    model: main,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        let last: LanguageModelV4 | undefined;
        let lastError: unknown;
        for (let i = 1; i <= MAX_TRIES; i++) {
          // Take turns, but prefer the model that can be asked soonest.
          const first: LanguageModelV4 = last === main ? backup : main;
          const second: LanguageModelV4 = first === main ? backup : main;
          const model: LanguageModelV4 = restLeft(first) <= restLeft(second) ? first : second;
          const wait = restLeft(model);
          if (last && wait > LONGEST_WAIT_MS) throw lastError;
          if (last && wait > 0) await sleep(wait, undefined, { signal: params.abortSignal });
          try {
            const result = await streamOnceItAnswers(model, params, i === MAX_TRIES ? limitMs * 2 : limitMs);
            resting.delete(keyOf(model));
            return model === backup ? withModelName(result, backup.modelId) : result;
          } catch (err) {
            const { code } = classifyModelError(err);
            const status = APICallError.isInstance(err) && err.statusCode ? ` HTTP ${err.statusCode}` : "";
            console.warn(`[Genie] ${model.modelId}: ${code}${status} (try ${i} of ${MAX_TRIES}).`);
            if (params.abortSignal?.aborted || !BACKUP_CODES.has(code)) throw err;
            if (code === "MODEL_QUOTA_EXCEEDED") resting.set(keyOf(model), Date.now() + quotaRestMs(err));
            last = model;
            lastError = err;
          }
        }
        throw lastError;
      },
    },
  });
}

/**
 * Resolves a provider-independent Vercel AI SDK LanguageModel from env config.
 * Supports `google` (default: gemini-3.5-flash-lite), `anthropic`, and `openai`.
 */
export function resolveLanguageModel(
  appEnv: AppEnv,
  override?: LanguageModel
): LanguageModel {
  if (override) return override;

  switch (appEnv.AI_PROVIDER) {
    case "google": {
      if (!appEnv.GOOGLE_GENERATIVE_AI_API_KEY) {
        throw new AgentModelError(
          "MODEL_NOT_CONFIGURED",
          "Genie AI is not configured yet: GOOGLE_GENERATIVE_AI_API_KEY is missing. You can still browse, manage your cart, and place orders directly from the Cart panel or over /mcp."
        );
      }
      const google = createGoogleGenerativeAI({
        apiKey: appEnv.GOOGLE_GENERATIVE_AI_API_KEY,
      });
      const main = google(appEnv.AI_MODEL);
      const backup = appEnv.AI_BACKUP_MODEL;
      return backup && backup !== appEnv.AI_MODEL ? withBackup(main, google(backup), FIRST_OUTPUT_LIMIT_MS, restingModels) : main;
    }
    case "anthropic": {
      if (!appEnv.ANTHROPIC_API_KEY) {
        throw new AgentModelError(
          "MODEL_NOT_CONFIGURED",
          "Genie AI is not configured yet: ANTHROPIC_API_KEY is missing."
        );
      }
      const anthropic = createAnthropic({ apiKey: appEnv.ANTHROPIC_API_KEY });
      return anthropic(appEnv.AI_MODEL);
    }
    case "openai": {
      if (!appEnv.OPENAI_API_KEY) {
        throw new AgentModelError(
          "MODEL_NOT_CONFIGURED",
          "Genie AI is not configured yet: OPENAI_API_KEY is missing."
        );
      }
      const openai = createOpenAI({ apiKey: appEnv.OPENAI_API_KEY });
      return openai(appEnv.AI_MODEL);
    }
  }
}

/**
 * Turns provider/network failures into honest, user-friendly SSE error objects.
 * Never leaks raw keys or invents a fake answer.
 */
export function classifyModelError(err: unknown): {
  code: string;
  message: string;
} {
  if (err instanceof AgentModelError) {
    return { code: err.code, message: err.message };
  }

  const status = APICallError.isInstance(err) ? `${err.statusCode} ` : "";
  const raw = status + (err instanceof Error ? err.message : String(err));
  const lower = raw.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted") ||
    lower.includes("too many requests")
  ) {
    return {
      code: "MODEL_QUOTA_EXCEEDED",
      message:
        "The AI model is busy or its free quota is used up right now. Please wait a minute and try again, or manage your cart directly.",
    };
  }

  if (
    lower.includes("401") ||
    lower.includes("api key") ||
    lower.includes("unauthorized") ||
    lower.includes("invalid_api_key")
  ) {
    return {
      code: "MODEL_AUTH_ERROR",
      message:
        "The AI model API key was rejected by the provider. Please check the server configuration.",
    };
  }

  if (
    lower.includes("503") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("unavailable")
  ) {
    return {
      code: "MODEL_BUSY",
      message:
        "The AI model is temporarily busy due to high demand. No unconfirmed order was placed. Please try again in a moment.",
    };
  }

  if (
    lower.includes("not found") ||
    lower.includes("404") ||
    lower.includes("deprecated")
  ) {
    return {
      code: "MODEL_UNAVAILABLE",
      message:
        "The configured AI model is unavailable right now. Please verify AI_MODEL in server settings.",
    };
  }

  if (lower.includes("timeout")) {
    return {
      code: "MODEL_TIMEOUT",
      message:
        "The AI model took too long to answer. No unconfirmed order was placed. Please try again.",
    };
  }

  if (
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return {
      code: "MODEL_NETWORK_ERROR",
      message:
        "Could not reach the AI model right now. Please try again in a moment.",
    };
  }

  return {
    code: "MODEL_ERROR",
    message:
      "The AI model failed to generate a reply. No unconfirmed order was placed. Please try again.",
  };
}
