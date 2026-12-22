import type { IncomingMessage } from "node:http";
import { Router, type NextFunction, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { DbClient } from "../db/index.js";
import { authenticateBearerToken, type AuthContext } from "../auth/service.js";
import { extractBearerToken } from "../middleware/auth.js";
import type { CommerceConfig } from "../commerce/rules.js";
import { createMcpServer } from "./server.js";

/**
 * Stateless Streamable HTTP router for `/mcp`.
 *
 * Security properties:
 * - Authenticates the bearer token and loads the user's profile FRESH on every request.
 * - Creates a fresh McpServer + StreamableHTTPServerTransport per POST request so no
 *   session state can ever leak across users or break on server restarts.
 * - Does not attach `req.auth` onto the raw Node request passed to MCP SDK transport,
 *   avoiding collision with the SDK's `AuthInfo` property.
 * - Answers GET and DELETE with 405 Method Not Allowed in stateless mode.
 */
export function createMcpRouter(
  db: DbClient,
  config: CommerceConfig
): Router {
  const router = Router();

  const authenticateFresh = async (
    req: Request,
    res: Response
  ): Promise<AuthContext | null> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).set("WWW-Authenticate", "Bearer").json({
        error: "UNAUTHORIZED",
        message: "Missing or malformed Authorization: Bearer token header.",
      });
      return null;
    }

    const auth = await authenticateBearerToken(db, token);
    if (!auth) {
      res.status(401).set("WWW-Authenticate", "Bearer").json({
        error: "UNAUTHORIZED",
        message: "Invalid, expired, or revoked bearer token.",
      });
      return null;
    }

    return auth;
  };

  router.post("/", async (req: Request, res: Response, _next: NextFunction) => {
    let auth: AuthContext | null = null;
    try {
      auth = await authenticateFresh(req, res);
      if (!auth) return;

      const server = createMcpServer(db, auth, config);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on("close", () => {
        void transport.close();
        void server.close();
      });

      await server.connect(transport);
      // We authenticate separately above and pass `auth` directly to createMcpServer,
      // so `req.auth` is always undefined on `/mcp`.
      await transport.handleRequest(req as unknown as IncomingMessage, res, req.body);
    } catch (err) {
      console.error(
        "MCP transport error:",
        err instanceof Error ? err.message : "Unknown error"
      );
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: "Internal server error",
          },
          id: null,
        });
      }
    }
  });

  const methodNotAllowed = async (req: Request, res: Response) => {
    const auth = await authenticateFresh(req, res);
    if (!auth) return;
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless mode. Use POST /mcp.",
      },
      id: null,
    });
  };

  // Express 5 sends a rejected async handler to the error handler. Calling it with `void`
  // would leave the rejection unhandled, and Node would shut the whole server down.
  router.all("/", methodNotAllowed);

  return router;
}
