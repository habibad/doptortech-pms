import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateReportVersionInput } from "@/modules/reports";
import { createReportCorrectionVersion } from "@/modules/reports/services/report-snapshot.service";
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
    const created = await createReportCorrectionVersion(
      prisma,
      ctx,
      id,
      (body ?? {}) as CreateReportVersionInput,
    );
    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/[id]/versions#POST"));
  }
}
