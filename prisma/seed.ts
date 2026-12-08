import "dotenv/config";
import { createPrismaClient } from "../src/server/database/prisma-client";
import { requireDatabaseUrl } from "../src/lib/env";

async function main(): Promise<void> {
  const databaseUrl = requireDatabaseUrl();
  const prisma = createPrismaClient(databaseUrl);

  try {
    // Phase 1 foundation: no speculative business records are seeded yet.
    await prisma.$queryRaw`SELECT 1`;
    console.info("[seed] Database connection verified. No seed records configured for Phase 1.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[seed] Seed script failed:",
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
