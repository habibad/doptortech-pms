import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { PublishKpiSnapshotInput } from "@/modules/performance";
import { publishKpiSnapshot } from "@/modules/performance/services/developer-kpi.service";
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
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id } = await context.params;

    const body = await parseJsonBody(request).catch(() => ({}));
    const updated = await publishKpiSnapshot(
      prisma,
      ctx,
      id,
      (body ?? {}) as PublishKpiSnapshotInput,
    );
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/kpis/[id]/publish#POST"));
  }
}
