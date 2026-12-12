import "server-only";
import { getAuthEnv } from "@/lib/env.server";
import type { DbClientLike } from "@/server/auth/audit";

export interface AuthCleanupResult {
  deletedRateLimits: number;
  deletedExpiredSessions: number;
  deletedResetTokens: number;
}

/**
 * Prunes expired authentication rate-limit buckets, past-retention expired sessions,
 * and past-retention consumed/expired reset tokens without removing active or audit-recent records.
 */
export async function cleanupExpiredAuthRecords(
  db: DbClientLike,
  options: {
    now?: Date;
    expiredSessionRetentionDays?: number;
    expiredTokenRetentionDays?: number;
  } = {},
): Promise<AuthCleanupResult> {
  const now = options.now ?? new Date();
  const authEnv = getAuthEnv();
  const staleWindowCutoff = new Date(
    now.getTime() - authEnv.rateLimitWindowSeconds * 1000,
  );
  const sessionRetentionMs = (options.expiredSessionRetentionDays ?? 30) * 86_400_000;
  const tokenRetentionMs = (options.expiredTokenRetentionDays ?? 7) * 86_400_000;
  const sessionCutoff = new Date(now.getTime() - sessionRetentionMs);
  const tokenCutoff = new Date(now.getTime() - tokenRetentionMs);

  const [rateLimitRes, sessionRes, resetTokenRes] = await Promise.all([
    db.authRateLimit.deleteMany({
      where: {
        OR: [
          {
            lockedUntil: null,
            windowStartedAt: { lt: staleWindowCutoff },
          },
          {
            lockedUntil: { lt: now },
            windowStartedAt: { lt: staleWindowCutoff },
          },
        ],
      },
    }),
    db.userSession.deleteMany({
      where: {
        expiresAt: { lt: sessionCutoff },
        revokedAt: null,
      },
    }),
    db.passwordResetToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: tokenCutoff } },
          { usedAt: { lt: tokenCutoff } },
        ],
      },
    }),
  ]);

  return {
    deletedRateLimits: rateLimitRes.count,
    deletedExpiredSessions: sessionRes.count,
    deletedResetTokens: resetTokenRes.count,
  };
}
