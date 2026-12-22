import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

/**
 * Hashes a password using scrypt with a 16-byte random salt.
 * Stored format: scrypt$<salt_hex>$<hash_hex>
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString(
    "hex"
  );
  return `scrypt$${salt}$${derived}`;
}

/**
 * Timing-safe verification of a password against a stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(derived, expected);
}

/**
 * Generates a cryptographically secure bearer token prefixed with `twg_`.
 * Never store or log the returned raw token.
 */
export function generateBearerToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const rawToken = `twg_${randomBytes(32).toString("base64url")}`;
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
    tokenPrefix: rawToken.slice(0, 10),
  };
}

/**
 * Returns the SHA-256 hex digest of a raw bearer token for DB storage/lookup.
 */
export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Generates an unpredictable DB-backed order confirmation ID.
 */
export function generateConfirmationId(): string {
  return `cnf_${randomBytes(24).toString("hex")}`;
}

/**
 * Generates an order ID suitable for display and API lookups.
 */
export function generateOrderId(): string {
  return `ORD-${randomBytes(5).toString("hex").toUpperCase()}`;
}
