import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
import { CommerceError } from "./commerce/errors.js";
import { buildCommerceConfig } from "./commerce/rules.js";
import { createAuthRouter } from "./routes/auth.js";
import { createChatRouter, type ChatRouterOptions } from "./routes/chat.js";
import { createVoiceRouter } from "./routes/voice.js";
import { createAgainRouter } from "./routes/again.js";
import { createCommerceRouter } from "./routes/commerce.js";
import { createGroupRouter } from "./routes/groups.js";
import { createEvalRouter } from "./routes/eval.js";
import { createMcpRouter } from "./mcp/router.js";
import { parseOriginList, type AppEnv } from "./config/env.js";

function hostOf(origin: string): string | null {
  return URL.canParse(origin) ? new URL(origin).host : null;
}

export function createApp(
  db: DbClient,
  appEnv: AppEnv,
  chatOptions?: ChatRouterOptions
) {
  const app = express();
  app.disable("x-powered-by");
  // Configure trusted reverse proxy hop count (Render often has 1–3; verify req.ip once live).
  if (appEnv.NODE_ENV === "production") app.set("trust proxy", appEnv.TRUST_PROXY_HOPS);

  const allowedOrigins = parseOriginList(appEnv.CORS_ORIGINS);

  app.use(helmet({ contentSecurityPolicy: false }));
  if (appEnv.NODE_ENV === "production") {
    const strictCsp = helmet.contentSecurityPolicy();
    // WebKit upgrades http://localhost assets to https:// when upgrade-insecure-requests is sent.
    const localHttpCsp = helmet.contentSecurityPolicy({
      useDefaults: true,
      directives: { "upgrade-insecure-requests": null },
    });
    app.use((req, res, next) => {
      const host = req.hostname;
      const isLoopbackHttp =
        !req.secure && (host === "localhost" || host === "127.0.0.1" || host === "::1");
      return (isLoopbackHttp ? localHttpCsp : strictCsp)(req, res, next);
    });
  }

  const allowedMcpOrigins = parseOriginList(appEnv.MCP_ALLOWED_ORIGINS);
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      // /mcp has its own list, so browser tools such as MCP Inspector can connect.
      const allowed = req.url?.startsWith("/mcp") ? allowedMcpOrigins : allowedOrigins;
      const sameHost = origin !== undefined && hostOf(origin) === req.headers.host;
      // No Origin header means a server, a CLI or a desktop MCP client.
      if (!origin || sameHost || allowed.includes(origin)) {
        callback(null, { origin: true, credentials: true, exposedHeaders: ["Mcp-Session-Id"] });
      } else {
        callback(new Error("Origin not allowed by CORS policy"));
      }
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

  const commerceConfig = buildCommerceConfig(appEnv);
  app.use("/mcp", createMcpRouter(db, commerceConfig));
  app.use("/api", createAuthRouter(db));
  app.use("/api", createEvalRouter(db, appEnv.EVAL_TOKEN_RATE_LIMIT_MAX));
  app.use("/api", createCommerceRouter(db, commerceConfig));
  app.use("/api", createGroupRouter(db, commerceConfig));
  app.use("/api", createAgainRouter(db, commerceConfig));
  app.use("/api", createChatRouter(db, appEnv, chatOptions));
  app.use("/api", createVoiceRouter(db, appEnv, chatOptions?.modelOverride));

  // 404 handler for unknown API routes
  app.use("/api", (_req, res) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "API route not found.",
    });
  });

  // Serve built React frontend (`client/dist`) from the same persistent service
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, "../../client/dist");
  const indexHtml = path.join(clientDist, "index.html");
  if (fs.existsSync(indexHtml)) {
    // The build puts a hash in these names, so a file never changes and can be kept for a year.
    app.use("/assets", express.static(path.join(clientDist, "assets"), { immutable: true, maxAge: "1y" }));
    app.use("/assets", (_req, res) => {
      res.sendStatus(404);
    });
    app.use(express.static(clientDist, { index: "index.html" }));
    app.get(/^(?!\/(?:api|mcp)(?:\/|$)).*/, (_req, res) => {
      // Pass `root: clientDist` so parent dot-directories (e.g. `.gemini`) don't trip `send`'s dotfile check.
      res.sendFile("index.html", { root: clientDist });
    });
  }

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

      if (err instanceof CommerceError) {
        res.status(err.statusCode).json({
          error: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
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
        (err as { type?: string }).type === "entity.too.large"
      ) {
        res.status(413).json({
          error: "PAYLOAD_TOO_LARGE",
          message: "Request body is too large.",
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
