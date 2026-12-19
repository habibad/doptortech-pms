import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getDatabasePoolEnv, isDatabaseConfigured, requireDatabaseUrl } from "@/lib/env";
import { ServiceUnavailableError, logServerError } from "@/lib/errors";

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 5_000;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
  isShuttingDown?: boolean;
  shutdownPromise?: Promise<void>;
  shutdownHooksRegistered?: boolean;
};

function assertSafePostgresSslConfig(connectionString: string): void {
  const parsed = new URL(connectionString);
  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();

  if (sslMode === "no-verify") {
    throw new Error(
      "Insecure PostgreSQL SSL configuration (sslmode=no-verify) is not permitted. Use sslmode=verify-full or sslmode=require.",
    );
  }

  if (
    process.env.NODE_ENV === "production" &&
    sslMode === "disable" &&
    parsed.hostname !== "localhost" &&
    parsed.hostname !== "127.0.0.1" &&
    parsed.hostname !== "::1"
  ) {
    throw new Error(
      "Non-local production PostgreSQL connections must not set sslmode=disable.",
    );
  }
}

function createConfiguredPool(connectionString: string): Pool {
  assertSafePostgresSslConfig(connectionString);
  const poolEnv = getDatabasePoolEnv();

  const pool = new Pool({
    connectionString,
    max: poolEnv.max,
    idleTimeoutMillis: poolEnv.idleTimeoutMillis,
    connectionTimeoutMillis: poolEnv.connectionTimeoutMillis,
    ...(poolEnv.statementTimeoutMs > 0 ? { statement_timeout: poolEnv.statementTimeoutMs } : {}),
  });

  pool.on("error", (err) => {
    logServerError(err, { context: "pg-pool:idle-client" });
  });

  return pool;
}

/**
 * Creates a PrismaClient backed by the Prisma 7 PostgreSQL driver adapter (`@prisma/adapter-pg`).
 */
export function createPrismaClient(connectionString: string, existingPool?: Pool): PrismaClient {
  const pool = existingPool ?? createConfiguredPool(connectionString);
  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export function isDatabaseShuttingDown(): boolean {
  return Boolean(globalForPrisma.isShuttingDown);
}

/**
 * Returns the singleton PrismaClient instance, reusing it across requests in production
 * and hot reloads in development so PostgreSQL connection pools are never leaked.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.isShuttingDown) {
    throw new ServiceUnavailableError(
      "Application is shutting down; database connections are draining.",
    );
  }

  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const connectionString = requireDatabaseUrl();
  const pool = globalForPrisma.pgPool ?? createConfiguredPool(connectionString);
  const client = createPrismaClient(connectionString, pool);

  globalForPrisma.pgPool = pool;
  globalForPrisma.prisma = client;

  return client;
}

/**
 * Idempotently drains Prisma and the underlying PostgreSQL connection pool with a bounded timeout.
 * Safe to invoke multiple times concurrently; prevents new database work during shutdown.
 */
export function shutdownDatabase(
  options: { timeoutMs?: number; reason?: string } = {},
): Promise<void> {
  if (globalForPrisma.shutdownPromise) {
    return globalForPrisma.shutdownPromise;
  }

  globalForPrisma.isShuttingDown = true;
  const timeoutMs = Math.max(250, options.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS);

  const drainTask = (async () => {
    const client = globalForPrisma.prisma;
    const pool = globalForPrisma.pgPool;

    try {
      if (client) {
        await client.$disconnect();
      }
      if (pool) {
        await pool.end();
      }
    } catch (error) {
      logServerError(error, { context: `db-shutdown:${options.reason ?? "manual"}` });
    } finally {
      globalForPrisma.prisma = undefined;
      globalForPrisma.pgPool = undefined;
    }
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutGuard = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      logServerError(
        new Error(`Database shutdown timed out after ${timeoutMs}ms.`),
        { context: `db-shutdown:${options.reason ?? "manual"}` },
      );
      resolve();
    }, timeoutMs);
    timer.unref?.();
  });

  globalForPrisma.shutdownPromise = Promise.race([drainTask, timeoutGuard]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });

  return globalForPrisma.shutdownPromise;
}

/**
 * Resets shutdown flags strictly for isolated unit testing.
 */
export function resetDatabaseLifecycleForTests(): void {
  if (process.env.NODE_ENV === "test") {
    globalForPrisma.isShuttingDown = false;
    globalForPrisma.shutdownPromise = undefined;
  }
}

/**
 * Registers idempotent SIGTERM and SIGINT listeners for graceful PostgreSQL pool draining.
 * Skipped in `test` mode and deduplicated on `globalThis` across Next.js hot reloads.
 * Does not call `process.exit()` directly so Next.js's built-in server close lifecycle completes cleanly.
 */
export function registerDatabaseShutdownHooks(): void {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  if (globalForPrisma.shutdownHooksRegistered) {
    return;
  }
  globalForPrisma.shutdownHooksRegistered = true;

  const handleSignal = (signal: NodeJS.Signals) => {
    void shutdownDatabase({ reason: signal });
  };

  process.once("SIGTERM", () => handleSignal("SIGTERM"));
  process.once("SIGINT", () => handleSignal("SIGINT"));
}

export type DatabaseHealthResult =
  | { status: "connected"; latencyMs: number }
  | { status: "unconfigured"; reason: string }
  | { status: "unavailable"; reason: string };

/**
 * Executes a lightweight connectivity check (`SELECT 1`) without exposing credentials or stack traces.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  if (globalForPrisma.isShuttingDown) {
    return {
      status: "unavailable",
      reason: "Server is shutting down.",
    };
  }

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
