import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DbClient } from "../db/index.js";
import type { AuthContext } from "../auth/service.js";
import type { CommerceConfig } from "../commerce/rules.js";

/**
 * Factory creating a fresh per-request stateless MCP server bound strictly
 * to the verified authenticated user (`auth`). Tool registrations are added in Part 2.
 */
export function createMcpServer(
  _db: DbClient,
  _auth: AuthContext,
  _config: CommerceConfig
): McpServer {
  return new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });
}
