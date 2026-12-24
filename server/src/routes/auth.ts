import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import {
  ChangePasswordRequestSchema,
  CreateTokenRequestSchema,
  isGuestEmail,
  LoginRequestSchema,
  SignupRequestSchema,
  UpdateProfileSchema,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import {
  authenticateBearerToken,
  canManageAccount,
  changeUserPassword,
  createGuestUser,
  isPasswordChangeAllowedForUser,
  isWebsiteLoginLabel,
  issueNamedToken,
  listAssistantTokens,
  loginUser,
  revokeToken,
  signupUser,
  updateUserProfile,
} from "../auth/service.js";
import { createRequireAuth, extractBearerToken } from "../middleware/auth.js";
import { visitorKey } from "../middleware/visitor.js";

export function createAuthRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  const authRateLimit = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "RATE_LIMITED",
      message: "Too many authentication requests. Please retry shortly.",
    },
  });

  const demoRateLimit = rateLimit({
    keyGenerator: visitorKey,
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "RATE_LIMITED",
      message: "Too many guest sessions started from this address. Please wait a minute and try again.",
    },
  });

  router.post(
    "/auth/demo",
    async (req, res, next) => {
      try {
        const existingToken = extractBearerToken(req.headers.authorization);
        if (existingToken) {
          const auth = await authenticateBearerToken(db, existingToken);
          if (auth && auth.tokenLabel === "session-guest" && isGuestEmail(auth.user.email)) {
            res.status(200).json({
              token: existingToken,
              user: auth.user,
              profile: auth.profile,
            });
            return;
          }
        }
        next();
      } catch (err) {
        next(err);
      }
    },
    demoRateLimit,
    async (_req, res, next) => {
      try {
        const result = await createGuestUser(db);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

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

  router.post("/auth/password", authRateLimit, requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      if (!isPasswordChangeAllowedForUser(auth.user)) {
        res.status(403).json({
          error: "PASSWORD_CHANGE_FORBIDDEN",
          message: "Password cannot be changed for demo, guest or test accounts.",
        });
        return;
      }
      if (!isWebsiteLoginLabel(auth.tokenLabel)) {
        res.status(403).json({
          error: "LOGIN_REQUIRED",
          message: "Log in on the website to change your password.",
        });
        return;
      }
      const parsed = ChangePasswordRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid password change payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await changeUserPassword(
        db,
        auth.userId,
        auth.tokenId,
        auth.tokenLabel,
        parsed.data
      );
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

  /** An assistant may order food, but it may not manage the account. */
  const requireLogin = (message: string): RequestHandler => (req, res, next) => {
    if (canManageAccount(req.auth!.tokenLabel)) return next();
    res.status(403).json({ error: "LOGIN_REQUIRED", message });
  };
  const requireTokenManager = requireLogin("Log in on the website to create, list or cancel assistant tokens.");

  router.patch("/profile", requireAuth, requireLogin("Log in on the website to change your food profile."), async (req, res, next) => {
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

  router.post("/auth/tokens", requireAuth, requireTokenManager, async (req, res, next) => {
    try {
      const parsed = CreateTokenRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid token request payload.",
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

  router.get("/auth/tokens", requireAuth, requireTokenManager, async (req, res, next) => {
    try {
      res.json({ tokens: await listAssistantTokens(db, req.auth!.userId) });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/auth/tokens/:id", requireAuth, requireTokenManager, async (req, res, next) => {
    try {
      const { userId } = req.auth!;
      const id = String(req.params.id);
      // Only a token of this user is in the list, so nobody can cancel another person's token.
      if (!(await listAssistantTokens(db, userId)).some((t) => t.id === id)) {
        res.status(404).json({ error: "TOKEN_NOT_FOUND", message: "This token was not found. It may be cancelled already." });
        return;
      }
      await revokeToken(db, id, userId);
      res.json({ tokens: await listAssistantTokens(db, userId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
