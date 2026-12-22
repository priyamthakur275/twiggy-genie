import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  CreateTokenRequestSchema,
  LoginRequestSchema,
  SignupRequestSchema,
  UpdateProfileSchema,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import {
  issueNamedToken,
  loginUser,
  revokeToken,
  signupUser,
  updateUserProfile,
} from "../auth/service.js";
import { createRequireAuth } from "../middleware/auth.js";

export function createAuthRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  const authRateLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "RATE_LIMITED",
      message: "Too many authentication requests. Please retry shortly.",
    },
  });

  router.post("/auth/signup", authRateLimit, async (req, res, next) => {
    try {
      const parsed = SignupRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid signup payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await signupUser(db, parsed.data);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/login", authRateLimit, async (req, res, next) => {
    try {
      const parsed = LoginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid login payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await loginUser(db, parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/logout", requireAuth, async (req, res, next) => {
    try {
      await revokeToken(db, req.auth!.tokenId, req.auth!.userId);
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get("/auth/me", requireAuth, (req, res) => {
    res.status(200).json({
      user: req.auth!.user,
      profile: req.auth!.profile,
    });
  });

  router.patch("/profile", requireAuth, async (req, res, next) => {
    try {
      const parsed = UpdateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid profile update payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await updateUserProfile(db, req.auth!.userId, parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/tokens", requireAuth, async (req, res, next) => {
    try {
      const parsed = CreateTokenRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid token request payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await issueNamedToken(
        db,
        req.auth!.userId,
        parsed.data.label,
        parsed.data.expires_in_days
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
