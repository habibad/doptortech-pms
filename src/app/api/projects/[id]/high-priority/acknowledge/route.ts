import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { acknowledgeProjectHighPriority } from "@/modules/projects/services/high-priority.service";
import type { AcknowledgeHighPriorityInput } from "@/modules/projects/validators/project.validators";
import { assertValidMutationOrigin, withNoStoreHeaders } from "@/server/auth";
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

    let body: AcknowledgeHighPriorityInput = {};
    try {
      const raw = await request.text();
      if (raw.trim().length > 0) {
        body = JSON.parse(raw) as AcknowledgeHighPriorityInput;
      }
    } catch {
      // Allow empty body when developer submits acknowledgement without optional note
    }

    const updated = await acknowledgeProjectHighPriority(prisma, ctx, id, body);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/projects/[id]/high-priority/acknowledge#POST"));
  }
}
