import { NextResponse, connection } from "next/server";
import { getServerEnv } from "@/lib/env.server";
import { checkDatabaseHealth } from "@/lib/prisma";

export async function GET(): Promise<NextResponse> {
  await connection();

  let environment = process.env.NODE_ENV ?? "development";
  try {
    environment = getServerEnv().NODE_ENV;
  } catch {
    // Keep health endpoint resilient if optional/public env vars are not yet loaded.
  }

  const database = await checkDatabaseHealth();
  const isHealthy = database.status === "connected";

  const payload = {
    status: isHealthy ? "ok" : "unavailable",
    environment,
    timestamp: new Date().toISOString(),
    database:
      database.status === "connected"
        ? { status: "connected", latencyMs: database.latencyMs }
        : { status: database.status, message: database.reason },
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
