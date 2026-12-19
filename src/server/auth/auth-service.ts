import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { getAuthEnv } from "@/lib/env.server";
import { BadRequestError, TooManyRequestsError, UnauthorizedError } from "@/lib/errors";
import {
  ZERO_AUDIT_ENTITY_ID,
  writeSecurityAuditLog,
} from "@/server/auth/audit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  assertActionNotRateLimited,
  assertLoginNotRateLimited,
  clearActionRateLimit,
  clearLoginRateLimitOnSuccess,
  recordActionFailure,
  recordFailedLoginAttempt,
} from "@/server/auth/rate-limit";
import {
  createUserSession,
  revokeAllUserSessions,
} from "@/server/auth/session";
import { resolveAuthorizationContext } from "@/server/security/authorization";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPasswordResetEmailContent,
  buildPasswordResetUrl,
} from "@/server/auth/password-reset-email";
import { generateOpaqueToken, hashOpaqueToken, normalizeEmail } from "@/server/auth/tokens";
import { sendTransactionalEmail } from "@/server/email/email.service";

// Syntactically valid dummy PHC Argon2id digest used solely for constant-work timing equalization
// when the target email does not exist. Not usable as a credential.
const TIMING_EQUALIZATION_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export interface LoginResult {
  user: AuthorizationContext;
  rawToken: string;
  expiresAt: Date;
}

export interface ForgotPasswordResult {
  submitted: true;
  message: string;
  devResetToken?: string;
}

/**
 * Authenticates a user with normalized email and password, enforcing DB-backed rate limits
 * and atomic session + audit persistence without leaking account existence.
 */
export async function loginWithPassword(
  db: PrismaClient,
  params: {
    email: string;
    password: string;
    ipAddress: string;
    userAgent?: string | null;
    now?: Date;
  },
): Promise<LoginResult> {
  const now = params.now ?? new Date();
  const email = normalizeEmail(params.email);

  await assertLoginNotRateLimited(db, {
    email,
    ipAddress: params.ipAddress,
    now,
  });

  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      isActive: true,
      employee: {
        select: {
          id: true,
          designation: true,
          isActive: true,
          department: {
            select: { name: true },
          },
        },
      },
      userRoles: {
        select: {
          role: {
            select: { code: true },
          },
        },
      },
    },
  });

  const candidateHash = user?.passwordHash ?? TIMING_EQUALIZATION_HASH;
  const passwordValid = await verifyPassword(params.password, candidateHash);

  const isAccountActive = Boolean(
    user && user.isActive && (!user.employee || user.employee.isActive),
  );

  if (!user || !passwordValid || !isAccountActive) {
    await recordFailedLoginAttempt(db, {
      email,
      ipAddress: params.ipAddress,
      now,
    });

    await writeSecurityAuditLog(db, {
      actorId: null,
      entityType: user ? "USER" : "AUTH_ATTEMPT",
      entityId: user?.id ?? ZERO_AUDIT_ENTITY_ID,
      action: "AUTH_LOGIN_FAILED",
      ipAddress: params.ipAddress,
      newValues: {
        reason: !user ? "account_not_found" : !passwordValid ? "invalid_credentials" : "inactive_account",
      },
    });

    throw new UnauthorizedError("Invalid email or password.");
  }

  return db.$transaction(async (tx) => {
    await clearLoginRateLimitOnSuccess(tx, {
      email,
      ipAddress: params.ipAddress,
      now,
    });

    const created = await createUserSession(tx, {
      userId: user.id,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      now,
    });

    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
    });

    const authContext = await resolveAuthorizationContext(tx, {
      sessionId: created.sessionId,
      userId: user.id,
      employeeId: user.employee?.id ?? null,
      name: user.name,
      email: user.email,
      designation: user.employee?.designation ?? null,
      departmentName: user.employee?.department.name ?? null,
      roles: user.userRoles.map((entry) => entry.role.code),
      lastLoginAt: now.toISOString(),
      sessionExpiresAt: created.expiresAt.toISOString(),
    });

    await writeSecurityAuditLog(tx, {
      actorId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "AUTH_LOGIN_SUCCESS",
      ipAddress: params.ipAddress,
      newValues: {
        sessionId: created.sessionId,
      },
    });

    return {
      rawToken: created.rawToken,
      expiresAt: created.expiresAt,
      user: authContext,
    };
  });
}

/**
 * Changes the authenticated user's password after verifying their current password,
 * then revokes all active sessions and any unused reset tokens inside one transaction.
 */
export async function changeUserPassword(
  db: PrismaClient,
  params: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    ipAddress?: string | null;
    now?: Date;
  },
): Promise<{ revokedSessionsCount: number }> {
  const now = params.now ?? new Date();

  const user = await db.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      passwordHash: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError("Authentication required.");
  }

  await assertActionNotRateLimited(db, {
    scope: "cp_user",
    identifier: user.id,
    now,
  });

  const currentValid = await verifyPassword(params.currentPassword, user.passwordHash);
  if (!currentValid) {
    const failure = await recordActionFailure(db, {
      scope: "cp_user",
      identifier: user.id,
      maxAttempts: 5,
      now,
    });
    if (failure.lockedUntil && failure.lockedUntil > now) {
      const retryAfter = Math.max(1, Math.ceil((failure.lockedUntil.getTime() - now.getTime()) / 1000));
      throw new TooManyRequestsError(
        "Too many incorrect password attempts. Please try again later.",
        retryAfter,
      );
    }
    throw new UnauthorizedError("Current password is incorrect.");
  }

  // Hash new password before acquiring transaction lock.
  const nextPasswordHash = await hashPassword(params.newPassword);

  return db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: nextPasswordHash },
    });

    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    const revokedSessionsCount = await revokeAllUserSessions(
      tx,
      user.id,
      "PASSWORD_CHANGED",
      now,
    );

    await clearActionRateLimit(tx, {
      scope: "cp_user",
      identifier: user.id,
    });

    await writeSecurityAuditLog(tx, {
      actorId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "AUTH_PASSWORD_CHANGED",
      ipAddress: params.ipAddress,
      newValues: {
        revokedSessionsCount,
      },
    });

    return { revokedSessionsCount };
  });
}

/**
 * Generates a single-use, SHA-256 hashed password reset token for an eligible active account.
 * Always returns a neutral response to prevent account enumeration.
 * Exposes `devResetToken` ONLY when explicitly enabled in non-production environments.
 */
export async function requestPasswordReset(
  db: PrismaClient,
  params: {
    email: string;
    ipAddress?: string | null;
    now?: Date;
  },
): Promise<ForgotPasswordResult> {
  const now = params.now ?? new Date();
  const authEnv = getAuthEnv();
  const normalized = normalizeEmail(params.email);

  const neutralResponse: ForgotPasswordResult = {
    submitted: true,
    message:
      "If an active account matches that email, a password reset link has been prepared.",
  };

  const user = await db.user.findUnique({
    where: { email: normalized },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      employee: {
        select: { isActive: true },
      },
    },
  });

  const isEligible = Boolean(
    user && user.isActive && (!user.employee || user.employee.isActive),
  );

  if (!user || !isEligible) {
    return neutralResponse;
  }

  const { rawToken, tokenHash } = generateOpaqueToken(32);
  const expiresAt = new Date(now.getTime() + authEnv.resetTokenTtlMinutes * 60 * 1000);

  const createdToken = await db.$transaction(async (tx) => {
    // Invalidate older unused reset tokens for this user to keep one valid pending token.
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    const tokenRecord = await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        requestedIp: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
      },
      select: {
        id: true,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "AUTH_PASSWORD_RESET_REQUESTED",
      ipAddress: params.ipAddress,
      newValues: {
        expiresAt: expiresAt.toISOString(),
      },
    });

    return tokenRecord;
  });

  const shouldExposeDevToken =
    authEnv.nodeEnv !== "production" && authEnv.exposeDevResetToken;

  const resetUrl = buildPasswordResetUrl(rawToken);
  const emailContent = buildPasswordResetEmailContent({
    recipientName: user.name,
    resetUrl,
    ttlMinutes: authEnv.resetTokenTtlMinutes,
  });

  let emailResult: {
    configured: boolean;
    delivered: boolean;
    messageId: string | null;
    reason?: string;
  };

  try {
    emailResult = await sendTransactionalEmail({
      to: user.email,
      subject: emailContent.subject,
      text: emailContent.text,
      html: emailContent.html,
    });
  } catch {
    emailResult = {
      configured: true,
      delivered: false,
      messageId: null,
      reason: "Password reset email dispatch failed.",
    };
  }

  if (!emailResult.delivered) {
    console.warn(
      `[auth:forgot-password] Reset email not delivered (configured=${emailResult.configured}, tokenId=${createdToken.id})`,
    );

    if (!shouldExposeDevToken) {
      // Avoid leaving a dangling live token in DB if neither SMTP nor a dev token sink delivered it.
      try {
        await db.passwordResetToken.updateMany({
          where: {
            id: createdToken.id,
            usedAt: null,
          },
          data: {
            usedAt: new Date(),
          },
        });
      } catch {
        // Keep response neutral even if compensating cleanup fails.
      }
    }
  }

  // Never possible when NODE_ENV === "production".
  if (shouldExposeDevToken) {
    return {
      ...neutralResponse,
      devResetToken: rawToken,
    };
  }

  return neutralResponse;
}

interface LockedResetTokenRow {
  id: string;
  user_id: string;
  expires_at: Date;
  used_at: Date | null;
}

/**
 * Atomically consumes a password reset token under a PostgreSQL `FOR UPDATE` row lock,
 * updates the user's password hash, invalidates pending reset tokens, and revokes all active sessions.
 */
export async function resetPasswordWithToken(
  db: PrismaClient,
  params: {
    token: string;
    newPassword: string;
    ipAddress?: string | null;
    now?: Date;
  },
): Promise<{ userId: string; revokedSessionsCount: number }> {
  const now = params.now ?? new Date();
  const tokenHash = hashOpaqueToken(params.token);

  // Verify token existence, unused state, expiry, and active user/employee status BEFORE Argon2id hashing.
  const preCheck = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      usedAt: true,
      user: {
        select: {
          isActive: true,
          employee: {
            select: { isActive: true },
          },
        },
      },
    },
  });

  if (
    !preCheck ||
    preCheck.usedAt !== null ||
    preCheck.expiresAt <= now ||
    !preCheck.user.isActive ||
    (preCheck.user.employee !== null && !preCheck.user.employee.isActive)
  ) {
    throw new BadRequestError("Invalid or expired password reset token.");
  }

  // Hash only after cheap pre-checks succeed; re-validate under SELECT ... FOR UPDATE lock inside tx.
  const nextPasswordHash = await hashPassword(params.newPassword);

  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedResetTokenRow[]>`
      SELECT "id", "user_id", "expires_at", "used_at"
      FROM "password_reset_tokens"
      WHERE "token_hash" = ${tokenHash}
      FOR UPDATE
    `;

    const tokenRecord = rows[0];
    if (!tokenRecord || tokenRecord.used_at !== null || tokenRecord.expires_at <= now) {
      throw new BadRequestError("Invalid or expired password reset token.");
    }

    const user = await tx.user.findUnique({
      where: { id: tokenRecord.user_id },
      select: {
        id: true,
        isActive: true,
        employee: {
          select: { isActive: true },
        },
      },
    });

    if (!user || !user.isActive || (user.employee !== null && !user.employee.isActive)) {
      throw new BadRequestError("Invalid or expired password reset token.");
    }

    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: tokenRecord.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw new BadRequestError("Invalid or expired password reset token.");
    }

    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: nextPasswordHash },
    });

    const revokedSessionsCount = await revokeAllUserSessions(
      tx,
      user.id,
      "PASSWORD_RESET",
      now,
    );

    await writeSecurityAuditLog(tx, {
      actorId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "AUTH_PASSWORD_RESET_COMPLETED",
      ipAddress: params.ipAddress,
      newValues: {
        resetTokenId: tokenRecord.id,
        revokedSessionsCount,
      },
    });

    return {
      userId: user.id,
      revokedSessionsCount,
    };
  });
}
