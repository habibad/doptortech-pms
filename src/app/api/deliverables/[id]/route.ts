import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getDeliverableDetail } from "@/modules/deliverables/services/deliverable.service";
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

    const item = await getDeliverableDetail(prisma, ctx, id);
    return withNoStoreHeaders(jsonSuccess(item));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/deliverables/[id]#GET"));
  }
}
