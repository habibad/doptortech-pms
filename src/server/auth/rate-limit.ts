import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { getAuthEnv } from "@/lib/env.server";
import { TooManyRequestsError } from "@/lib/errors";
import type { DbClientLike } from "@/server/auth/audit";
import {
  createRateLimitBucketKey,
  normalizeEmail,
  type RateLimitScope,
} from "@/server/auth/tokens";

export interface RateLimitPolicy {
  maxAttempts: number;
  ipMaxAttempts: number;
  emailMaxAttempts: number;
  windowSeconds: number;
  lockoutSeconds: number;
}

export interface ActionRateLimitOptions {
  scope: RateLimitScope;
  identifier: string;
  maxAttempts: number;
  windowSeconds?: number;
  lockoutSeconds?: number;
  now?: Date;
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
    emailMaxAttempts: overrides?.emailMaxAttempts ?? Math.max(maxAttempts * 2, 10),
    windowSeconds: overrides?.windowSeconds ?? env.rateLimitWindowSeconds,
    lockoutSeconds: overrides?.lockoutSeconds ?? env.rateLimitLockoutSeconds,
  };
}

function getBucketKeys(email: string, ipAddress: string): {
  emailIpKey: string;
  ipKey: string;
  emailKey: string;
} {
  const normalized = normalizeEmail(email);
  return {
    emailIpKey: createRateLimitBucketKey("email_ip", `${normalized}|${ipAddress}`),
    ipKey: createRateLimitBucketKey("ip", ipAddress),
    emailKey: createRateLimitBucketKey("email", normalized),
  };
}

async function assertBucketsNotLocked(
  db: DbClientLike,
  bucketKeys: string[],
  now: Date,
  message = "Too many attempts. Please try again later.",
): Promise<void> {
  const activeLocks = await db.authRateLimit.findMany({
    where: {
      bucketKey: { in: bucketKeys },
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
  throw new TooManyRequestsError(message, retryAfterSeconds);
}

/**
 * Checks whether `(email + ip)`, independent `ip`, or standalone normalized `email` bucket
 * is currently locked. Throws `429 TooManyRequestsError` with safe `retryAfterSeconds`.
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
  const { emailIpKey, ipKey, emailKey } = getBucketKeys(params.email, params.ipAddress);

  await assertBucketsNotLocked(
    db,
    [emailIpKey, ipKey, emailKey],
    now,
    "Too many login attempts. Please try again later.",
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
 * Atomically records a failed login attempt across `email_ip`, `ip`, and `email` buckets.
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
  const { emailIpKey, ipKey, emailKey } = getBucketKeys(params.email, params.ipAddress);

  const [emailIpResult, ipResult, emailResult] = await Promise.all([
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
    incrementBucketAtomic(db, {
      bucketKey: emailKey,
      maxAttempts: policy.emailMaxAttempts,
      windowSeconds: policy.windowSeconds,
      lockoutSeconds: policy.lockoutSeconds,
      now,
    }),
  ]);

  const lockTimes = [
    emailIpResult.locked_until,
    ipResult.locked_until,
    emailResult.locked_until,
  ]
    .filter((d): d is Date => d !== null)
    .map((d) => d.getTime());

  return {
    lockedUntil: lockTimes.length > 0 ? new Date(Math.max(...lockTimes)) : null,
  };
}

/**
 * Clears prior failure state for `(email + ip)` and unlocked `ip` / `email` buckets after valid auth.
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
  const { emailIpKey, ipKey, emailKey } = getBucketKeys(params.email, params.ipAddress);

  await db.authRateLimit.deleteMany({
    where: {
      OR: [
        { bucketKey: emailIpKey },
        { bucketKey: ipKey, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
        { bucketKey: emailKey, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      ],
    },
  });
}

/**
 * Checks if an action-scoped rate-limit bucket (e.g., `fp_ip`, `rp_ip`, `cp_user`) is locked.
 */
export async function assertActionNotRateLimited(
  db: DbClientLike,
  options: Pick<ActionRateLimitOptions, "scope" | "identifier" | "now">,
): Promise<void> {
  const now = options.now ?? new Date();
  const bucketKey = createRateLimitBucketKey(options.scope, options.identifier);
  await assertBucketsNotLocked(db, [bucketKey], now);
}

/**
 * Atomically checks and consumes one attempt for sensitive non-login actions (e.g. forgot-password / reset-password).
 * Throws `TooManyRequestsError` when already locked or when this attempt trips the threshold.
 */
export async function consumeActionRateLimit(
  db: DbClientLike,
  options: ActionRateLimitOptions,
): Promise<{ attemptCount: number; lockedUntil: Date | null }> {
  const now = options.now ?? new Date();
  const env = getAuthEnv();
  const windowSeconds = options.windowSeconds ?? env.rateLimitWindowSeconds;
  const lockoutSeconds = options.lockoutSeconds ?? env.rateLimitLockoutSeconds;
  const bucketKey = createRateLimitBucketKey(options.scope, options.identifier);

  await assertBucketsNotLocked(db, [bucketKey], now);

  const row = await incrementBucketAtomic(db, {
    bucketKey,
    maxAttempts: options.maxAttempts,
    windowSeconds,
    lockoutSeconds,
    now,
  });

  if (row.locked_until && row.locked_until > now && row.attempt_count > options.maxAttempts) {
    const retryAfter = Math.max(1, Math.ceil((row.locked_until.getTime() - now.getTime()) / 1000));
    throw new TooManyRequestsError("Too many attempts. Please try again later.", retryAfter);
  }

  return {
    attemptCount: row.attempt_count,
    lockedUntil: row.locked_until,
  };
}

/**
 * Records a failed verification attempt (e.g., wrong current password on change-password) atomically.
 */
export async function recordActionFailure(
  db: DbClientLike,
  options: ActionRateLimitOptions,
): Promise<{ attemptCount: number; lockedUntil: Date | null }> {
  const now = options.now ?? new Date();
  const env = getAuthEnv();
  const windowSeconds = options.windowSeconds ?? env.rateLimitWindowSeconds;
  const lockoutSeconds = options.lockoutSeconds ?? env.rateLimitLockoutSeconds;
  const bucketKey = createRateLimitBucketKey(options.scope, options.identifier);

  const row = await incrementBucketAtomic(db, {
    bucketKey,
    maxAttempts: options.maxAttempts,
    windowSeconds,
    lockoutSeconds,
    now,
  });

  return {
    attemptCount: row.attempt_count,
    lockedUntil: row.locked_until,
  };
}

/**
 * Clears an action-scoped bucket after successful verification.
 */
export async function clearActionRateLimit(
  db: DbClientLike,
  options: Pick<ActionRateLimitOptions, "scope" | "identifier">,
): Promise<void> {
  const bucketKey = createRateLimitBucketKey(options.scope, options.identifier);
  await db.authRateLimit.deleteMany({
    where: { bucketKey },
  });
}
