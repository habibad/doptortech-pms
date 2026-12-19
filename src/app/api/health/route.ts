import { NextResponse, connection } from "next/server";
import { checkDatabaseHealth } from "@/lib/prisma";

/**
 * Minimal public service availability endpoint.
 * Intentionally omits runtime environment, database hosts, latency timings,
 * exception messages, and internal configuration details.
 */
export async function GET(): Promise<NextResponse> {
  await connection();

  const database = await checkDatabaseHealth();
  const isHealthy = database.status === "connected";

  const payload = {
    status: isHealthy ? "ok" : "unavailable",
    service: "doptortech-pms",
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
    headers: {
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
