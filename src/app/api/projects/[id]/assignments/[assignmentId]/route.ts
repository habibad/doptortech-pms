import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { endProjectAssignment } from "@/modules/projects/services/assignment.service";
import { assertValidMutationOrigin, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id, assignmentId } = await context.params;

    const updated = await endProjectAssignment(prisma, ctx, id, assignmentId);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(
      jsonError(error, "api/projects/[id]/assignments/[assignmentId]#DELETE"),
    );
  }
}
