import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { AcknowledgeHandoverInput } from "@/modules/handovers";
import { acknowledgeHandover } from "@/modules/handovers/services/handover.service";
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

    let body: AcknowledgeHandoverInput = {};
    try {
      const raw = await request.text();
      if (raw.trim().length > 0) {
        body = JSON.parse(raw) as AcknowledgeHandoverInput;
      }
    } catch {
      body = {};
    }

    const updated = await acknowledgeHandover(prisma, ctx, id, body);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/handovers/[id]/acknowledge#POST"));
  }
}
