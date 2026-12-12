import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { isDatabaseConfigured, requireDatabaseUrl } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

/**
 * Creates a PrismaClient backed by the Prisma 7 PostgreSQL driver adapter (`@prisma/adapter-pg`).
 */
export function createPrismaClient(connectionString: string, existingPool?: Pool): PrismaClient {
  const pool =
    existingPool ??
    new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
    });
  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/**
 * Returns the singleton PrismaClient instance, reusing it across requests in production
 * and hot reloads in development so PostgreSQL connection pools are never leaked.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const connectionString = requireDatabaseUrl();
  const pool =
    globalForPrisma.pgPool ??
    new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
    });
  const client = createPrismaClient(connectionString, pool);

  globalForPrisma.pgPool = pool;
  globalForPrisma.prisma = client;

  return client;
}

export type DatabaseHealthResult =
  | { status: "connected"; latencyMs: number }
  | { status: "unconfigured"; reason: string }
  | { status: "unavailable"; reason: string };

/**
 * Executes a lightweight connectivity check (`SELECT 1`) without exposing credentials or stack traces.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  if (!isDatabaseConfigured()) {
    return {
      status: "unconfigured",
      reason: "Database connection is not configured.",
    };
  }

  const startedAt = Date.now();

  try {
    const client = getPrismaClient();
    await client.$queryRaw`SELECT 1`;
    return {
      status: "connected",
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      status: "unavailable",
      reason: "Database connectivity check failed.",
    };
  }
}
