import "dotenv/config";
import { requireDatabaseUrl } from "../src/lib/env";
import { createPrismaClient } from "../src/server/database/prisma-client";

async function testDatabaseConnection(): Promise<void> {
  const connectionString = requireDatabaseUrl();
  const prisma = createPrismaClient(connectionString);

  try {
    await prisma.$queryRaw`SELECT 1`;
    console.info("[db:test] PostgreSQL connection verified successfully (SELECT 1).");
  } finally {
    await prisma.$disconnect();
  }
}

testDatabaseConnection().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown database connection error";
  console.error(`[db:test] Database connectivity check failed: ${message}`);
  process.exitCode = 1;
});
