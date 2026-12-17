import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getEmployeeKpiDetail } from "@/modules/performance/services/developer-kpi.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id } = await context.params;

    const detail = await getEmployeeKpiDetail(prisma, ctx, id);
    return withNoStoreHeaders(jsonSuccess(detail));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/kpis/employees/[id]#GET"));
  }
}
