import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { UpdateHandoverDraftInput } from "@/modules/handovers";
import { getHandoverDetail, updateHandoverDraft } from "@/modules/handovers/services/handover.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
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

    const data = await getHandoverDetail(prisma, ctx, id);
    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/handovers/[id]#GET"));
  }
}

export async function PATCH(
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

    const body = await parseJsonBody(request);
    const updated = await updateHandoverDraft(prisma, ctx, id, body as UpdateHandoverDraftInput);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/handovers/[id]#PATCH"));
  }
}
