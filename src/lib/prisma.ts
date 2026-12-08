import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  checkDatabaseHealth,
  getPrismaClient,
  type DatabaseHealthResult,
} from "@/server/database/prisma-client";
import { isDatabaseConfigured } from "@/lib/env.server";

/**
 * Lazy singleton PrismaClient proxy for server-only Next.js modules.
 * Defers initialization until a model or query method is accessed so modules
 * can safely import `prisma` when DATABASE_URL is not yet configured.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    if (prop === "then") {
      return undefined;
    }

    const client = getPrismaClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export {
  checkDatabaseHealth,
  getPrismaClient as getPrisma,
  isDatabaseConfigured,
  type DatabaseHealthResult,
};
