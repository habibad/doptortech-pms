import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { ReorderMilestonesInput } from "@/modules/milestones";
import { reorderMilestones } from "@/modules/milestones/services/milestone.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const body = await parseJsonBody(request);
    const items = await reorderMilestones(prisma, ctx, body as ReorderMilestonesInput);
    return withNoStoreHeaders(jsonSuccess(items));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/milestones/reorder#POST"));
  }
}
