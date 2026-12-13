import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { AssignProjectMemberInput } from "@/modules/projects";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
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

    const body = await parseJsonBody(request);
    const updated = await assignProjectMember(prisma, ctx, id, body as AssignProjectMemberInput);
    return withNoStoreHeaders(jsonSuccess(updated, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/projects/[id]/assignments#POST"));
  }
}
