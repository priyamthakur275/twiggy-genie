import type { NextFunction, Request, Response } from "express";
import type { DbClient } from "../db/index.js";
import { authenticateBearerToken, type AuthContext } from "../auth/service.js";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function extractBearerToken(
  authHeader: string | undefined
): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer" || !parts[1]) {
    return null;
  }
  return parts[1];
}

export function createRequireAuth(db: DbClient) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Missing or malformed Authorization: Bearer token header.",
        });
        return;
      }

      const auth = await authenticateBearerToken(db, token);
      if (!auth) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Invalid, expired, or revoked bearer token.",
        });
        return;
      }

      req.auth = auth;
      next();
    } catch (err) {
      next(err);
    }
  };
}
