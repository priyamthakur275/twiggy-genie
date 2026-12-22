import { APICallError, wrapLanguageModel, type LanguageModel } from "ai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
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

const BUSY_CODES = new Set(["MODEL_QUOTA_EXCEEDED", "MODEL_BUSY"]);

/**
 * Sends a model call to `backup` when `main` is busy or out of quota.
 * Google counts the free quota per model, so the backup has its own. Only the failed model
 * call is repeated, never a tool, so nothing can be added or ordered twice.
 */
export function withBackup(main: LanguageModelV4, backup: LanguageModelV4): LanguageModelV4 {
  return wrapLanguageModel({
    model: main,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream();
        } catch (err) {
          const { code } = classifyModelError(err);
          if (!BUSY_CODES.has(code)) throw err;
          console.warn(`[Genie] ${main.modelId}: ${code}. Using ${backup.modelId}.`);
          return backup.doStream(params);
        }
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
      return backup && backup !== appEnv.AI_MODEL ? withBackup(main, google(backup)) : main;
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

  if (
    lower.includes("timeout") ||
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
