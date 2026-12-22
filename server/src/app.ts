import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import helmet from "helmet";
import { sql } from "drizzle-orm";
import type { DbClient } from "./db/index.js";
import { dishes, restaurants } from "./db/schema.js";
import { AuthError } from "./auth/service.js";
import { createAuthRouter } from "./routes/auth.js";
import { createEvalRouter } from "./routes/eval.js";
import { parseOriginList, type AppEnv } from "./config/env.js";

export function createApp(db: DbClient, appEnv: AppEnv) {
  const app = express();
  app.disable("x-powered-by");

  const allowedOrigins = parseOriginList(appEnv.CORS_ORIGINS);

  app.use(
    helmet({
      contentSecurityPolicy: appEnv.NODE_ENV === "production" ? undefined : false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / CLI / MCP Inspector requests with no Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin not allowed by CORS policy"));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Health endpoint verifies DB connectivity and dataset seed status
  app.get("/api/health", async (_req, res) => {
    try {
      const [rCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(restaurants);
      const [dCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(dishes);

      res.status(200).json({
        status: "ok",
        service: "twiggy-genie",
        database: "connected",
        counts: {
          restaurants: rCount?.count ?? 0,
          dishes: dCount?.count ?? 0,
        },
        ai_provider: appEnv.AI_PROVIDER,
        ai_configured: Boolean(
          (appEnv.AI_PROVIDER === "google" &&
            appEnv.GOOGLE_GENERATIVE_AI_API_KEY) ||
            (appEnv.AI_PROVIDER === "anthropic" && appEnv.ANTHROPIC_API_KEY) ||
            (appEnv.AI_PROVIDER === "openai" && appEnv.OPENAI_API_KEY)
        ),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: "degraded",
        service: "twiggy-genie",
        database: "disconnected",
      });
    }
  });

  app.use("/api", createAuthRouter(db));
  app.use("/api", createEvalRouter(db, appEnv.EVAL_TOKEN_RATE_LIMIT_MAX));

  // 404 handler for unknown API routes
  app.use("/api", (_req, res) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "API route not found.",
    });
  });

  // Safe centralized error handler (never leaks stack traces or secrets)
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({
          error: err.code,
          message: err.message,
        });
        return;
      }

      if (
        err instanceof Error &&
        err.message === "Origin not allowed by CORS policy"
      ) {
        res.status(403).json({
          error: "CORS_FORBIDDEN",
          message: "Request origin is not permitted.",
        });
        return;
      }

      if (
        typeof err === "object" &&
        err !== null &&
        "type" in err &&
        (err as { type?: string }).type === "entity.parse.failed"
      ) {
        res.status(400).json({
          error: "INVALID_JSON",
          message: "Malformed JSON request body.",
        });
        return;
      }

      if (appEnv.NODE_ENV !== "test") {
        console.error(
          "Unhandled server error:",
          err instanceof Error ? err.message : "Unknown error"
        );
      }

      res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      });
    }
  );

  return app;
}
