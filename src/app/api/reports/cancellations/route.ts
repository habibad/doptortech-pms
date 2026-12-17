import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { extractReportQueryFilters } from "@/modules/reports";
import { getCancellationRefundReport } from "@/modules/reports/services/report-analytics.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();
  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const filters = extractReportQueryFilters(new URL(request.url).searchParams);
    const data = await getCancellationRefundReport(prisma, ctx, filters, false);
    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/cancellations#GET"));
  }
}
