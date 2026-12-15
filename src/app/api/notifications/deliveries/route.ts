import { connection } from "next/server";
import { getSmtpEnv } from "@/lib/env.server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { listEmailDeliveries } from "@/modules/notifications/services/notification.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { searchParams } = new URL(request.url);

    const data = await listEmailDeliveries(prisma, ctx, {
      status: optionalParam(searchParams.get("status")) as never,
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });
    return withNoStoreHeaders(
      jsonSuccess({
        ...data,
        smtpConfigured: getSmtpEnv().configured,
      }),
    );
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/deliveries#GET"));
  }
}
