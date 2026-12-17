import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getKpiDashboard } from "@/modules/performance/services/developer-kpi.service";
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

    const data = await getKpiDashboard(prisma, ctx, {
      periodId: optionalParam(searchParams.get("periodId")),
      employeeId: optionalParam(searchParams.get("employeeId")),
      includeHistory: optionalParam(searchParams.get("includeHistory")) as never,
    });
    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/kpis#GET"));
  }
}
