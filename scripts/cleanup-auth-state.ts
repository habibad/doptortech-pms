import "dotenv/config";
import { requireDatabaseUrl } from "../src/lib/env";
import { cleanupExpiredAuthRecords } from "../src/server/auth/cleanup";
import { createPrismaClient } from "../src/server/database/prisma-client";

async function main(): Promise<void> {
  const prisma = createPrismaClient(requireDatabaseUrl());
  try {
    const result = await cleanupExpiredAuthRecords(prisma);
    console.info("[auth:cleanup] Completed:", result);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
