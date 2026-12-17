import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateMonthlyReportInput } from "@/modules/reports";
import {
  createOrRecalculateMonthlyReport,
  listPersistedMonthlyReports,
} from "@/modules/reports/services/report-snapshot.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();
  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const sp = new URL(request.url).searchParams;
    const periodId = sp.get("periodId")?.trim() || undefined;
    const reportType = (sp.get("reportType")?.trim() || undefined) as never;
    const items = await listPersistedMonthlyReports(prisma, ctx, { periodId, reportType });
    return withNoStoreHeaders(jsonSuccess({ items }));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/monthly#GET"));
  }
}

export async function POST(request: Request) {
  await connection();
  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const body = await parseJsonBody(request);
    const saved = await createOrRecalculateMonthlyReport(
      prisma,
      ctx,
      body as CreateMonthlyReportInput,
    );
    return withNoStoreHeaders(jsonSuccess(saved, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/monthly#POST"));
  }
}
