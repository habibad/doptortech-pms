import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateInternalNoteInput } from "@/modules/communications";
import { createInternalCommunicationNote } from "@/modules/communications/services/communication.service";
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
    const created = await createInternalCommunicationNote(
      prisma,
      ctx,
      body as CreateInternalNoteInput,
    );
    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/communications/notes#POST"));
  }
}
