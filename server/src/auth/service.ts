import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, like, lt, ne, notExists, or } from "drizzle-orm";
import {
  CITY_TEST_LOCATIONS,
  isGuestEmail,
  isReservedEmail,
  isReservedTokenLabel,
  type Allergen,
  type ChangePasswordRequest,
  type City,
  type Diet,
  type EvalTokenRequest,
  type LoginRequest,
  type PublicProfile,
  type PublicUser,
  type SignupRequest,
  type UpdateProfileRequest,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import {
  apiTokens,
  auditEvents,
  orderConfirmations,
  orders,
  userProfiles,
  users,
} from "../db/schema.js";
import { DEMO_ACCOUNT } from "../db/seed.js";
import {
  generateBearerToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./crypto.js";

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
    public readonly code: string = "AUTH_ERROR"
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AuthContext {
  userId: string;
  tokenId: string;
  tokenLabel: string;
  user: PublicUser;
  profile: PublicProfile;
}

/** Logins of the website itself. They end with Log out, so they are not in the list of assistant tokens. */
const WEBSITE_LOGIN_LABELS = new Set(["session-signup", "session-login", "session-guest"]);
/** Server-issued login tokens that may change the profile and manage assistant tokens (eval-token is the only login that a test user has). */
const ACCOUNT_MANAGER_LABELS = new Set([...WEBSITE_LOGIN_LABELS, "eval-token"]);

export const MAX_ASSISTANT_TOKENS = 10;

export function canManageAccount(tokenLabel: string): boolean {
  return ACCOUNT_MANAGER_LABELS.has(tokenLabel);
}

export function isWebsiteLoginLabel(tokenLabel: string): boolean {
  return WEBSITE_LOGIN_LABELS.has(tokenLabel);
}

export function isPasswordChangeAllowedForUser(user: Pick<PublicUser, "email" | "is_eval_user">): boolean {
  return (
    user.email !== DEMO_ACCOUNT.email &&
    !isGuestEmail(user.email) &&
    !user.is_eval_user
  );
}

function toPublicUser(row: typeof users.$inferSelect): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    is_eval_user: row.isEvalUser,
    created_at: row.createdAt.toISOString(),
  };
}

function toPublicProfile(row: typeof userProfiles.$inferSelect): PublicProfile {
  return {
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    location_is_estimated: row.locationIsEstimated,
    diet: row.diet,
    allergens: row.allergens,
    default_budget: row.defaultBudget,
    updated_at: row.updatedAt.toISOString(),
  };
}

function resolveLocation(
  city: City,
  address?: string,
  lat?: number,
  lng?: number
): { address: string; lat: number; lng: number; locationIsEstimated: boolean } {
  const fallback = CITY_TEST_LOCATIONS[city];
  const hasCoords = typeof lat === "number" && typeof lng === "number";
  return {
    address: address ?? fallback.address,
    lat: hasCoords ? lat : fallback.lat,
    lng: hasCoords ? lng : fallback.lng,
    locationIsEstimated: !hasCoords,
  };
}

export async function signupUser(
  db: DbClient,
  input: SignupRequest
): Promise<{
  token: string;
  user: PublicUser;
  profile: PublicProfile;
}> {
  if (isReservedEmail(input.email)) {
    throw new AuthError(
      "This email domain is reserved. Use your own email address.",
      400,
      "RESERVED_EMAIL"
    );
  }

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (existing.length > 0) {
    throw new AuthError(
      "An account with this email already exists.",
      409,
      "EMAIL_EXISTS"
    );
  }

  const passwordHash = hashPassword(input.password);
  const { rawToken, tokenHash, tokenPrefix } = generateBearerToken();
  const loc = resolveLocation(input.city, input.address, input.lat, input.lng);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const result = await db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        name: input.name,
        email: input.email,
        passwordHash,
        isEvalUser: false,
      })
      .returning();

    if (!createdUser) {
      throw new Error("Failed to create user record");
    }

    const [createdProfile] = await tx
      .insert(userProfiles)
      .values({
        userId: createdUser.id,
        address: loc.address,
        city: input.city,
        lat: loc.lat,
        lng: loc.lng,
        locationIsEstimated: loc.locationIsEstimated,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.default_budget,
      })
      .returning();

    if (!createdProfile) {
      throw new Error("Failed to create user profile record");
    }

    await tx.insert(apiTokens).values({
      userId: createdUser.id,
      tokenHash,
      tokenPrefix,
      label: "session-signup",
      expiresAt,
    });

    await tx.insert(auditEvents).values({
      userId: createdUser.id,
      eventType: "user_signup",
      severity: "info",
      source: "rest",
      details: { city: input.city, diet: input.diet, tokenPrefix },
    });

    return {
      user: toPublicUser(createdUser),
      profile: toPublicProfile(createdProfile),
    };
  });

  return { token: rawToken, ...result };
}

export async function loginUser(
  db: DbClient,
  input: LoginRequest
): Promise<{
  token: string;
  user: PublicUser;
  profile: PublicProfile;
}> {
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (!userRow || !verifyPassword(input.password, userRow.passwordHash)) {
    throw new AuthError(
      "Invalid email or password.",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  const [profileRow] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userRow.id))
    .limit(1);

  if (!profileRow) {
    throw new AuthError("User profile not found.", 500, "PROFILE_MISSING");
  }

  const { rawToken, tokenHash, tokenPrefix } = generateBearerToken();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await db.insert(apiTokens).values({
    userId: userRow.id,
    tokenHash,
    tokenPrefix,
    label: "session-login",
    expiresAt,
  });

  await db.insert(auditEvents).values({
    userId: userRow.id,
    eventType: "user_login",
    severity: "info",
    source: "rest",
    details: { tokenPrefix },
  });

  return {
    token: rawToken,
    user: toPublicUser(userRow),
    profile: toPublicProfile(profileRow),
  };
}

interface IsolatedUserOptions {
  name: string;
  email: string;
  isEvalUser: boolean;
  tokenLabel: string;
  expiresInMs: number;
  city: City;
  address: string;
  lat: number;
  lng: number;
  locationIsEstimated: boolean;
  diet: Diet;
  allergens: Allergen[];
  defaultBudget: number;
  auditEventType: string;
  auditDetails?: Record<string, unknown>;
}

async function createIsolatedUser(
  db: DbClient,
  opts: IsolatedUserOptions
): Promise<{
  token: string;
  user: PublicUser;
  profile: PublicProfile;
}> {
  const randomPassword = randomBytes(32).toString("base64url");
  const passwordHash = hashPassword(randomPassword);
  const { rawToken, tokenHash, tokenPrefix } = generateBearerToken();
  const expiresAt = new Date(Date.now() + opts.expiresInMs);

  const created = await db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        name: opts.name,
        email: opts.email,
        passwordHash,
        isEvalUser: opts.isEvalUser,
      })
      .returning();

    if (!createdUser) {
      throw new Error("Failed to create isolated user");
    }

    const [createdProfile] = await tx
      .insert(userProfiles)
      .values({
        userId: createdUser.id,
        address: opts.address,
        city: opts.city,
        lat: opts.lat,
        lng: opts.lng,
        locationIsEstimated: opts.locationIsEstimated,
        diet: opts.diet,
        allergens: opts.allergens,
        defaultBudget: opts.defaultBudget,
      })
      .returning();

    if (!createdProfile) {
      throw new Error("Failed to create isolated user profile");
    }

    await tx.insert(apiTokens).values({
      userId: createdUser.id,
      tokenHash,
      tokenPrefix,
      label: opts.tokenLabel,
      expiresAt,
    });

    await tx.insert(auditEvents).values({
      userId: createdUser.id,
      eventType: opts.auditEventType,
      severity: "info",
      source: "rest",
      details: {
        city: opts.city,
        diet: opts.diet,
        allergens: opts.allergens,
        budget: opts.defaultBudget,
        locationIsEstimated: opts.locationIsEstimated,
        tokenPrefix,
        ...opts.auditDetails,
      },
    });

    return {
      user: toPublicUser(createdUser),
      profile: toPublicProfile(createdProfile),
    };
  });

  return { token: rawToken, ...created };
}

/**
 * Required automated evaluation contract:
 * Creates a fresh, isolated user with the submitted profile on every call
 * and returns a usable MCP bearer token.
 */
export async function createEvalUserAndToken(
  db: DbClient,
  input: EvalTokenRequest
): Promise<{ token: string; userId: string }> {
  const evalId = randomUUID();
  const loc = resolveLocation(input.city, input.address, input.lat, input.lng);
  const created = await createIsolatedUser(db, {
    name: `Eval User (${input.city}, ${input.diet})`,
    email: `eval_${evalId}@eval.twiggy.local`,
    isEvalUser: true,
    tokenLabel: "eval-token",
    expiresInMs: 7 * 24 * 60 * 60 * 1000,
    city: input.city,
    address: loc.address,
    lat: loc.lat,
    lng: loc.lng,
    locationIsEstimated: loc.locationIsEstimated,
    diet: input.diet as Diet,
    allergens: input.allergens as Allergen[],
    defaultBudget: input.budget,
    auditEventType: "eval_token_issued",
  });

  return { token: created.token, userId: created.user.id };
}

const GUEST_TTL_MS = 24 * 60 * 60 * 1000;
const GUEST_CLEANUP_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const GUEST_CLEANUP_BATCH = 20;

/**
 * Removes a few guests whose demo is over. A guest whose assistant still has a working token stays,
 * or Claude Desktop would stop working before the date that the Connect page has promised.
 */
export async function cleanupOldGuests(db: DbClient): Promise<number> {
  const cutoff = new Date(Date.now() - GUEST_CLEANUP_AGE_MS);
  try {
    return await db.transaction(async (tx) => {
      const stale = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            like(users.email, "%@guest.twiggy.local"),
            eq(users.isEvalUser, false),
            lt(users.createdAt, cutoff),
            notExists(
              tx
                .select({ id: apiTokens.id })
                .from(apiTokens)
                .where(and(eq(apiTokens.userId, users.id), isNull(apiTokens.revokedAt), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))))
            )
          )
        )
        .orderBy(asc(users.createdAt))
        .limit(GUEST_CLEANUP_BATCH);

      if (stale.length === 0) return 0;
      const staleIds = stale.map((g) => g.id);

      // Remove orders first because orders.confirmation_id restricts cascade deletion of order_confirmations.
      await tx.delete(orders).where(inArray(orders.userId, staleIds));

      const deleted = await tx
        .delete(users)
        .where(
          and(
            inArray(users.id, staleIds),
            like(users.email, "%@guest.twiggy.local"),
            eq(users.isEvalUser, false),
            lt(users.createdAt, cutoff)
          )
        )
        .returning({ id: users.id });

      return deleted.length;
    });
  } catch (err) {
    console.error(
      "Guest cleanup failed (non-fatal):",
      err instanceof Error ? err.message : "Unknown error"
    );
    return 0;
  }
}

export async function createGuestUser(db: DbClient): Promise<{
  token: string;
  user: PublicUser;
  profile: PublicProfile;
}> {
  const guestId = randomUUID();
  const created = await createIsolatedUser(db, {
    name: "Guest",
    email: `guest_${guestId}@guest.twiggy.local`,
    isEvalUser: false,
    tokenLabel: "session-guest",
    expiresInMs: GUEST_TTL_MS,
    city: DEMO_ACCOUNT.city,
    address: DEMO_ACCOUNT.address,
    lat: DEMO_ACCOUNT.lat,
    lng: DEMO_ACCOUNT.lng,
    locationIsEstimated: false,
    diet: DEMO_ACCOUNT.diet,
    allergens: [...DEMO_ACCOUNT.allergens],
    defaultBudget: DEMO_ACCOUNT.defaultBudget,
    auditEventType: "guest_demo_started",
  });

  // Best-effort cleanup of stale guests; must never block the new guest.
  await cleanupOldGuests(db);

  return created;
}

export async function issueNamedToken(
  db: DbClient,
  userId: string,
  label: string,
  expiresInDays: number
): Promise<{
  token: string;
  token_prefix: string;
  label: string;
  expires_at: string;
}> {
  const trimmedLabel = label.trim();
  if (isReservedTokenLabel(trimmedLabel)) {
    throw new AuthError(
      "This token label is reserved. Choose a different label.",
      400,
      "RESERVED_LABEL"
    );
  }

  const { rawToken, tokenHash, tokenPrefix } = generateBearerToken();
  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    // Lock the user row so concurrent requests cannot exceed MAX_ASSISTANT_TOKENS.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");

    const activeRows = await tx
      .select({ label: apiTokens.label })
      .from(apiTokens)
      .where(
        and(
          eq(apiTokens.userId, userId),
          isNull(apiTokens.revokedAt),
          or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))
        )
      );
    const activeCount = activeRows.filter((t) => !ACCOUNT_MANAGER_LABELS.has(t.label)).length;
    if (activeCount >= MAX_ASSISTANT_TOKENS) {
      throw new AuthError(
        `You can have at most ${MAX_ASSISTANT_TOKENS} working assistant tokens. Cancel one on the Connect page first.`,
        409,
        "TOKEN_LIMIT_REACHED"
      );
    }

    await tx.insert(apiTokens).values({
      userId,
      tokenHash,
      tokenPrefix,
      label: trimmedLabel,
      expiresAt,
    });

    await tx.insert(auditEvents).values({
      userId,
      eventType: "api_token_issued",
      severity: "info",
      source: "rest",
      details: { label: trimmedLabel, tokenPrefix, expiresInDays },
    });
  });

  return {
    token: rawToken,
    token_prefix: tokenPrefix,
    label: trimmedLabel,
    expires_at: expiresAt.toISOString(),
  };
}

/** The tokens that this user made for assistants and that still work. The secret itself is never stored. */
export async function listAssistantTokens(db: DbClient, userId: string) {
  const rows = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))))
    .orderBy(desc(apiTokens.createdAt));
  return rows
    .filter((t) => !ACCOUNT_MANAGER_LABELS.has(t.label))
    .map((t) => ({
      id: t.id,
      label: t.label,
      created_at: t.createdAt.toISOString(),
      last_used_at: t.lastUsedAt?.toISOString() ?? null,
      expires_at: t.expiresAt?.toISOString() ?? null,
    }));
}

export async function revokeToken(
  db: DbClient,
  tokenId: string,
  userId: string
): Promise<void> {
  await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)));

  await db.insert(auditEvents).values({
    userId,
    eventType: "token_revoked",
    severity: "info",
    source: "rest",
    details: { tokenId },
  });
}

export async function authenticateBearerToken(
  db: DbClient,
  rawToken: string
): Promise<AuthContext | null> {
  const trimmed = rawToken.trim();
  if (!trimmed || !trimmed.startsWith("twg_")) {
    return null;
  }

  const tokenHash = hashToken(trimmed);
  const now = new Date();

  const [row] = await db
    .select({
      tokenId: apiTokens.id,
      tokenLabel: apiTokens.label,
      user: users,
      profile: userProfiles,
    })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(
      and(
        eq(apiTokens.tokenHash, tokenHash),
        isNull(apiTokens.revokedAt),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now))
      )
    )
    .limit(1);

  if (!row) {
    return null;
  }

  // Best-effort lastUsedAt touch (non-blocking for auth correctness)
  db.update(apiTokens)
    .set({ lastUsedAt: now })
    .where(eq(apiTokens.id, row.tokenId))
    .catch(() => {});

  return {
    userId: row.user.id,
    tokenId: row.tokenId,
    tokenLabel: row.tokenLabel,
    user: toPublicUser(row.user),
    profile: toPublicProfile(row.profile),
  };
}

export async function changeUserPassword(
  db: DbClient,
  userId: string,
  currentTokenId: string,
  tokenLabel: string,
  input: ChangePasswordRequest
): Promise<{ ok: true; revoked_other_tokens: number }> {
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) {
    throw new AuthError("User not found.", 404, "USER_NOT_FOUND");
  }

  if (
    !isPasswordChangeAllowedForUser({
      email: userRow.email,
      is_eval_user: userRow.isEvalUser,
    })
  ) {
    throw new AuthError(
      "Password cannot be changed for demo, guest or test accounts.",
      403,
      "PASSWORD_CHANGE_FORBIDDEN"
    );
  }

  if (!isWebsiteLoginLabel(tokenLabel)) {
    throw new AuthError(
      "Log in on the website to change your password.",
      403,
      "LOGIN_REQUIRED"
    );
  }

  if (!verifyPassword(input.current_password, userRow.passwordHash)) {
    throw new AuthError(
      "Your current password is not right.",
      400,
      "INVALID_CURRENT_PASSWORD"
    );
  }

  const newHash = hashPassword(input.new_password);
  const now = new Date();

  const revokedOtherTokens = await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: newHash, updatedAt: now })
      .where(eq(users.id, userId));

    const revoked = await tx
      .update(apiTokens)
      .set({ revokedAt: now })
      .where(
        and(
          eq(apiTokens.userId, userId),
          ne(apiTokens.id, currentTokenId),
          isNull(apiTokens.revokedAt)
        )
      )
      .returning({ id: apiTokens.id });

    await tx.insert(auditEvents).values({
      userId,
      eventType: "password_changed",
      severity: "info",
      source: "rest",
      details: { revoked_other_tokens: revoked.length },
    });

    return revoked.length;
  });

  return { ok: true, revoked_other_tokens: revokedOtherTokens };
}

export async function updateUserProfile(
  db: DbClient,
  userId: string,
  input: UpdateProfileRequest
): Promise<{ user: PublicUser; profile: PublicProfile }> {
  const [currentProfile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);

  if (!currentProfile) {
    throw new AuthError("Profile not found.", 404, "PROFILE_NOT_FOUND");
  }

  const updated = await db.transaction(async (tx) => {
    let userRow: typeof users.$inferSelect | undefined;
    if (input.name !== undefined) {
      const [u] = await tx
        .update(users)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning();
      userRow = u;
    } else {
      const [u] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      userRow = u;
    }

    const nextCity = input.city ?? currentProfile.city;
    const cityChanged = input.city !== undefined && input.city !== currentProfile.city;
    const hasExplicitCoords =
      typeof input.lat === "number" && typeof input.lng === "number";

    let nextAddress = input.address ?? currentProfile.address;
    let nextLat = input.lat ?? currentProfile.lat;
    let nextLng = input.lng ?? currentProfile.lng;
    let nextEstimated = currentProfile.locationIsEstimated;

    if (hasExplicitCoords) {
      nextEstimated = false;
    } else if (cityChanged || input.address !== undefined) {
      // The old coordinates belong to the old address, so the ETA would be wrong.
      const fallback = CITY_TEST_LOCATIONS[nextCity];
      nextAddress = input.address ?? fallback.address;
      nextLat = fallback.lat;
      nextLng = fallback.lng;
      nextEstimated = true;
    }

    const [profileRow] = await tx
      .update(userProfiles)
      .set({
        address: nextAddress,
        city: nextCity,
        lat: nextLat,
        lng: nextLng,
        locationIsEstimated: nextEstimated,
        diet: input.diet ?? currentProfile.diet,
        allergens: input.allergens ?? currentProfile.allergens,
        defaultBudget: input.default_budget ?? currentProfile.defaultBudget,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning();

    if (!userRow || !profileRow) {
      throw new AuthError("Failed to update profile.", 500, "UPDATE_FAILED");
    }

    const safetySensitiveChange =
      input.address !== undefined ||
      input.city !== undefined ||
      input.lat !== undefined ||
      input.lng !== undefined ||
      input.diet !== undefined ||
      input.allergens !== undefined ||
      input.default_budget !== undefined;

    if (safetySensitiveChange) {
      await tx
        .update(orderConfirmations)
        .set({ invalidatedAt: new Date() })
        .where(
          and(
            eq(orderConfirmations.userId, userId),
            isNull(orderConfirmations.consumedAt),
            isNull(orderConfirmations.invalidatedAt)
          )
        );
    }

    await tx.insert(auditEvents).values({
      userId,
      eventType: "profile_updated",
      severity: "info",
      source: "rest",
      details: {
        updatedFields: Object.keys(input),
        invalidatedConfirmations: safetySensitiveChange,
      },
    });

    return {
      user: toPublicUser(userRow),
      profile: toPublicProfile(profileRow),
    };
  });

  return updated;
}
