import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Base contract for database repositories backed by Prisma ORM.
 * Repositories encapsulate Prisma queries and return strongly typed domain results.
 */
export abstract class BaseRepository {
  protected readonly db: PrismaClient;

  protected constructor(db: PrismaClient) {
    this.db = db;
  }
}
