import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { DbClientLike } from "@/server/repositories/base-repository";

/**
 * Safe public-safe user selection; NEVER includes `passwordHash`.
 */
export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type SafeUserRecord = Prisma.UserGetPayload<{
  select: typeof SAFE_USER_SELECT;
}>;

/**
 * Finds an existing user by normalized email returning safe metadata only.
 */
export async function findSafeUserByEmail(
  db: DbClientLike,
  normalizedEmail: string,
): Promise<SafeUserRecord | null> {
  return db.user.findUnique({
    where: { email: normalizedEmail },
    select: SAFE_USER_SELECT,
  });
}

/**
 * Finds an existing user by ID returning safe metadata only.
 */
export async function findSafeUserById(
  db: DbClientLike,
  userId: string,
): Promise<SafeUserRecord | null> {
  return db.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });
}

/**
 * Updates basic user profile fields (`name`).
 */
export async function updateUserNameRecord(
  db: DbClientLike,
  userId: string,
  name: string,
): Promise<SafeUserRecord> {
  return db.user.update({
    where: { id: userId },
    data: { name },
    select: SAFE_USER_SELECT,
  });
}

/**
 * Updates `User.isActive` without exposing sensitive credentials.
 */
export async function updateUserActiveStatusRecord(
  db: DbClientLike,
  userId: string,
  isActive: boolean,
): Promise<SafeUserRecord> {
  return db.user.update({
    where: { id: userId },
    data: { isActive },
    select: SAFE_USER_SELECT,
  });
}
