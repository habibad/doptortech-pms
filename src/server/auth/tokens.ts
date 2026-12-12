import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { getAuthEnv, getDatabaseUrl } from "@/lib/env.server";

export interface GeneratedOpaqueToken {
  rawToken: string;
  tokenHash: string;
}

/**
 * Generates a 32-byte cryptographically random base64url token and its SHA-256 digest.
 * Only the SHA-256 hash should ever be persisted in PostgreSQL.
 */
export function generateOpaqueToken(byteLength = 32): GeneratedOpaqueToken {
  const rawToken = randomBytes(byteLength).toString("base64url");
  const tokenHash = hashOpaqueToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Computes deterministic SHA-256 hex digest for session or reset tokens.
 */
export function hashOpaqueToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function getRateLimitHmacSecret(): string {
  const authEnv = getAuthEnv();
  if (authEnv.rateLimitSecret) {
    return authEnv.rateLimitSecret;
  }

  if (authEnv.nodeEnv === "production") {
    throw new Error(
      "AUTH_RATE_LIMIT_SECRET is required in production and cannot fall back to derived keys.",
    );
  }

  // Non-production local development / test fallback only.
  const dbUrl = getDatabaseUrl();
  const baseMaterial = dbUrl ?? "doptortech-dev-test-rate-limit-fallback";
  return createHash("sha256")
    .update(`doptortech-auth-rate-limit-key-v1:${baseMaterial}`, "utf8")
    .digest("hex");
}

/**
 * Generates a keyed HMAC bucket identifier so raw emails and client IPs are never stored
 * inside `auth_rate_limits.bucket_key`.
 */
export type RateLimitScope =
  | "ip"
  | "email_ip"
  | "email"
  | "fp_ip"
  | "fp_email"
  | "rp_ip"
  | "cp_user";

export function createRateLimitBucketKey(scope: RateLimitScope, identifier: string): string {
  const secret = getRateLimitHmacSecret();
  const digest = createHmac("sha256", secret).update(`${scope}:${identifier}`, "utf8").digest("hex");
  return `${scope}:${digest}`;
}

/**
 * Normalizes an email address consistently before lookups or keyed bucket derivation.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
