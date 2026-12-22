import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { escalateProjectHighPriority } from "@/modules/projects/services/high-priority.service";
import type { EscalateHighPriorityInput } from "@/modules/projects/validators/project.validators";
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
    const body = (await parseJsonBody(request)) as EscalateHighPriorityInput;
    const updated = await escalateProjectHighPriority(prisma, ctx, id, body);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/projects/[id]/high-priority/escalate#POST"));
  }
}
