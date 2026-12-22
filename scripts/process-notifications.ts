import "dotenv/config";
import { Pool } from "pg";
import { requireDatabaseUrl } from "@/lib/env";
import {
  processPendingEmailDeliveries,
  scanHighPriorityEscalationReminders,
  scanTimelineDeadlineReminders,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { createPrismaClient } from "@/server/database/prisma-client";

async function main() {
  const pool = new Pool({ connectionString: requireDatabaseUrl(), max: 5 });
  const prisma = createPrismaClient(requireDatabaseUrl(), pool);
  try {
    const deadlineResult = await scanTimelineDeadlineReminders(prisma, { hoursAhead: 48 });
    const highPriorityResult = await scanHighPriorityEscalationReminders(prisma);
    const emailResult = await processPendingEmailDeliveries(prisma, { limit: 50 });

    console.log("[notifications:process] Completed:", {
      deadlineScan: deadlineResult,
      highPriorityReminderScan: highPriorityResult,
      emailOutbox: emailResult,
    });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
