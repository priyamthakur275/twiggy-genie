import { isIP } from "node:net";
import type { Request } from "express";
import { ipKeyGenerator } from "express-rate-limit";

/**
 * The visitor's address, for the limits on logins, guests and AI messages.
 * On Render the last proxy is shared and can change, so counting by it would mix visitors up.
 * Cloudflare stands in front of every onrender.com address, writes CF-Connecting-IP itself, and
 * answers 403 to a request that brings its own. Without a trusted proxy the header proves nothing.
 */
export function visitorKey(req: Request): string {
  const header = req.app.get("trust proxy") ? req.get("cf-connecting-ip") : undefined;
  return ipKeyGenerator(header && isIP(header) ? header : (req.ip ?? "unknown"));
}
