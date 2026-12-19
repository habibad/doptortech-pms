import type { Instrumentation } from "next";
import { logServerError } from "@/lib/errors";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerDatabaseShutdownHooks } = await import(
      "@/server/database/prisma-client"
    );
    registerDatabaseShutdownHooks();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  logServerError(err, {
    context: `next:${context.routeType}:${context.routePath}`,
    requestId: typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined,
    method: request.method,
    path: request.path,
  });
};
