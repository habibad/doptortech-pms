import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { getAuthEnv } from "@/lib/env.server";
import { TooManyRequestsError } from "@/lib/errors";
import type { DbClientLike } from "@/server/auth/audit";
import { createRateLimitBucketKey, normalizeEmail } from "@/server/auth/tokens";

export interface RateLimitPolicy {
  maxAttempts: number;
  ipMaxAttempts: number;
  windowSeconds: number;
  lockoutSeconds: number;
}

interface RateLimitRow {
  attempt_count: number;
  locked_until: Date | null;
}

function resolveRateLimitPolicy(overrides?: Partial<RateLimitPolicy>): RateLimitPolicy {
  const env = getAuthEnv();
  const maxAttempts = overrides?.maxAttempts ?? env.rateLimitMaxAttempts;
  return {
    maxAttempts,
    ipMaxAttempts: overrides?.ipMaxAttempts ?? Math.max(maxAttempts * 3, maxAttempts),
    windowSeconds: overrides?.windowSeconds ?? env.rateLimitWindowSeconds,
    lockoutSeconds: overrides?.lockoutSeconds ?? env.rateLimitLockoutSeconds,
  };
}

function getBucketKeys(email: string, ipAddress: string): {
  emailIpKey: string;
  ipKey: string;
} {
  const normalized = normalizeEmail(email);
  return {
    emailIpKey: createRateLimitBucketKey("email_ip", `${normalized}|${ipAddress}`),
    ipKey: createRateLimitBucketKey("ip", ipAddress),
  };
}

/**
 * Checks whether the normalized `(email + ip)` or independent `ip` bucket is currently locked.
 * Throws `TooManyRequestsError` with safe `retryAfterSeconds` if throttled.
 */
export async function assertLoginNotRateLimited(
  db: DbClientLike,
  params: {
    email: string;
    ipAddress: string;
    now?: Date;
    policy?: Partial<RateLimitPolicy>;
  },
): Promise<void> {
  const now = params.now ?? new Date();
  const { emailIpKey, ipKey } = getBucketKeys(params.email, params.ipAddress);

  const activeLocks = await db.authRateLimit.findMany({
    where: {
      bucketKey: { in: [emailIpKey, ipKey] },
      lockedUntil: { gt: now },
    },
    select: { lockedUntil: true },
  });

  if (activeLocks.length === 0) {
    return;
  }

  let latestLockMs = 0;
  for (const row of activeLocks) {
    if (row.lockedUntil) {
      latestLockMs = Math.max(latestLockMs, row.lockedUntil.getTime());
    }
  }

  const retryAfterSeconds = Math.max(1, Math.ceil((latestLockMs - now.getTime()) / 1000));
  throw new TooManyRequestsError(
    "Too many login attempts. Please try again later.",
    retryAfterSeconds,
  );
}

async function incrementBucketAtomic(
  db: DbClientLike,
  params: {
    bucketKey: string;
    maxAttempts: number;
    windowSeconds: number;
    lockoutSeconds: number;
    now: Date;
  },
): Promise<RateLimitRow> {
  const lockedUntil = new Date(params.now.getTime() + params.lockoutSeconds * 1000);
  const newId = randomUUID();

  const rows = await (db as PrismaClient).$queryRaw<RateLimitRow[]>`
    INSERT INTO "auth_rate_limits" (
      "id",
      "bucket_key",
      "attempt_count",
      "window_started_at",
      "locked_until",
      "updated_at"
    )
    VALUES (
      ${newId}::uuid,
      ${params.bucketKey},
      1,
      ${params.now}::timestamptz,
      CASE WHEN 1 >= ${params.maxAttempts}::integer THEN ${lockedUntil}::timestamptz ELSE NULL::timestamptz END,
      ${params.now}::timestamptz
    )
    ON CONFLICT ("bucket_key") DO UPDATE SET
      "attempt_count" = CASE
        WHEN "auth_rate_limits"."locked_until" IS NOT NULL
          AND "auth_rate_limits"."locked_until" > ${params.now}::timestamptz
          THEN "auth_rate_limits"."attempt_count" + 1
        WHEN "auth_rate_limits"."window_started_at" + (${params.windowSeconds}::integer * INTERVAL '1 second') <= ${params.now}::timestamptz
          OR ("auth_rate_limits"."locked_until" IS NOT NULL AND "auth_rate_limits"."locked_until" <= ${params.now}::timestamptz)
          THEN 1
        ELSE "auth_rate_limits"."attempt_count" + 1
      END,
      "window_started_at" = CASE
        WHEN "auth_rate_limits"."locked_until" IS NOT NULL
          AND "auth_rate_limits"."locked_until" > ${params.now}::timestamptz
          THEN "auth_rate_limits"."window_started_at"
        WHEN "auth_rate_limits"."window_started_at" + (${params.windowSeconds}::integer * INTERVAL '1 second') <= ${params.now}::timestamptz
          OR ("auth_rate_limits"."locked_until" IS NOT NULL AND "auth_rate_limits"."locked_until" <= ${params.now}::timestamptz)
          THEN ${params.now}::timestamptz
        ELSE "auth_rate_limits"."window_started_at"
      END,
      "locked_until" = CASE
        WHEN "auth_rate_limits"."locked_until" IS NOT NULL
          AND "auth_rate_limits"."locked_until" > ${params.now}::timestamptz
          THEN "auth_rate_limits"."locked_until"
        WHEN (
          CASE
            WHEN "auth_rate_limits"."window_started_at" + (${params.windowSeconds}::integer * INTERVAL '1 second') <= ${params.now}::timestamptz
              OR ("auth_rate_limits"."locked_until" IS NOT NULL AND "auth_rate_limits"."locked_until" <= ${params.now}::timestamptz)
              THEN 1
            ELSE "auth_rate_limits"."attempt_count" + 1
          END
        ) >= ${params.maxAttempts}::integer
          THEN ${lockedUntil}::timestamptz
        ELSE NULL::timestamptz
      END,
      "updated_at" = ${params.now}::timestamptz
    RETURNING "attempt_count", "locked_until";
  `;

  return rows[0] ?? { attempt_count: 1, locked_until: null };
}

/**
 * Atomically records a failed authentication attempt across both `email_ip` and `ip` buckets.
 * Safe against concurrent login races via single-statement PostgreSQL UPSERT.
 */
export async function recordFailedLoginAttempt(
  db: DbClientLike,
  params: {
    email: string;
    ipAddress: string;
    now?: Date;
    policy?: Partial<RateLimitPolicy>;
  },
): Promise<{ lockedUntil: Date | null }> {
  const now = params.now ?? new Date();
  const policy = resolveRateLimitPolicy(params.policy);
  const { emailIpKey, ipKey } = getBucketKeys(params.email, params.ipAddress);

  const [emailIpResult, ipResult] = await Promise.all([
    incrementBucketAtomic(db, {
      bucketKey: emailIpKey,
      maxAttempts: policy.maxAttempts,
      windowSeconds: policy.windowSeconds,
      lockoutSeconds: policy.lockoutSeconds,
      now,
    }),
    incrementBucketAtomic(db, {
      bucketKey: ipKey,
      maxAttempts: policy.ipMaxAttempts,
      windowSeconds: policy.windowSeconds,
      lockoutSeconds: policy.lockoutSeconds,
      now,
    }),
  ]);

  const lockTimes = [emailIpResult.locked_until, ipResult.locked_until]
    .filter((d): d is Date => d !== null)
    .map((d) => d.getTime());

  return {
    lockedUntil: lockTimes.length > 0 ? new Date(Math.max(...lockTimes)) : null,
  };
}

/**
 * Clears prior failure state for the `(email + ip)` bucket and unlocked `ip` bucket
 * after a verified successful authentication.
 */
export async function clearLoginRateLimitOnSuccess(
  db: DbClientLike,
  params: {
    email: string;
    ipAddress: string;
    now?: Date;
  },
): Promise<void> {
  const now = params.now ?? new Date();
  const { emailIpKey, ipKey } = getBucketKeys(params.email, params.ipAddress);

  await db.authRateLimit.deleteMany({
    where: {
      OR: [
        { bucketKey: emailIpKey },
        { bucketKey: ipKey, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      ],
    },
  });
}
