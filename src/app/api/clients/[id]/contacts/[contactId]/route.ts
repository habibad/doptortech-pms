import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { UpdateClientContactInput } from "@/modules/clients";
import { updateClientContact } from "@/modules/clients/services/client.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; contactId: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id, contactId } = await context.params;

    const body = await parseJsonBody(request);
    const contact = await updateClientContact(
      prisma,
      ctx,
      id,
      contactId,
      body as UpdateClientContactInput,
    );

    return withNoStoreHeaders(jsonSuccess(contact));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/clients/[id]/contacts/[contactId]#PATCH"));
  }
}
