import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { ReviewScopeChangeInput } from "@/modules/projects";
import { reviewScopeChangeRequest } from "@/modules/projects/services/scope-change.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; changeId: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id, changeId } = await context.params;

    const body = await parseJsonBody(request);
    const updated = await reviewScopeChangeRequest(
      prisma,
      ctx,
      id,
      changeId,
      body as ReviewScopeChangeInput,
    );
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(
      jsonError(error, "api/projects/[id]/scope-changes/[changeId]#PATCH"),
    );
  }
}
