import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { listAuditLogs } from "@/modules/audit/services/audit-query.service";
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
    const result = await listAuditLogs(prisma, ctx, {
      action: optionalParam(searchParams.get("action")),
      entityType: optionalParam(searchParams.get("entityType")),
      actorId: optionalParam(searchParams.get("actorId")),
      search: optionalParam(searchParams.get("search")),
      from: optionalParam(searchParams.get("from")) as never,
      to: optionalParam(searchParams.get("to")) as never,
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/audit-logs#GET"));
  }
}
