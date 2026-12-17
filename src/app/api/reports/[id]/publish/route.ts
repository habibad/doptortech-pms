import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { PublishMonthlyReportInput } from "@/modules/reports";
import { publishMonthlyReport } from "@/modules/reports/services/report-snapshot.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  try {
    assertValidMutationOrigin(request);
    const { id } = await context.params;
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const body = await parseJsonBody(request).catch(() => ({}));
    const published = await publishMonthlyReport(
      prisma,
      ctx,
      id,
      (body ?? {}) as PublishMonthlyReportInput,
    );
    return withNoStoreHeaders(jsonSuccess(published));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/[id]/publish#POST"));
  }
}
