import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { EvalTokenRequestSchema } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { createEvalUserAndToken } from "../auth/service.js";
import { visitorKey } from "../middleware/visitor.js";

/**
 * Required non-negotiable competition contract:
 * POST /api/eval/token
 * Creates a fresh isolated user with the submitted profile and returns { token }.
 */
export function createEvalRouter(
  db: DbClient,
  rateLimitMax: number = 120
): Router {
  const router = Router();

  const evalLimiter = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 60 * 1000,
    max: rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "RATE_LIMITED",
      message: "Too many evaluation token requests. Please retry shortly.",
    },
  });

  router.post("/eval/token", evalLimiter, async (req, res, next) => {
    try {
      const parsed = EvalTokenRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid evaluation profile payload.",
          issues: parsed.error.issues,
        });
        return;
      }

      const { token } = await createEvalUserAndToken(db, parsed.data);
      // Exact required response shape
      res.status(200).json({ token });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
