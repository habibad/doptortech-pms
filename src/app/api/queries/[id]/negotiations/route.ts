import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { RecordNegotiationInput } from "@/modules/sales";
import {
  listNegotiationsForQuery,
  recordNegotiation,
} from "@/modules/sales/services/negotiation.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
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

    const items = await listNegotiationsForQuery(prisma, ctx, id);
    return withNoStoreHeaders(jsonSuccess(items));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/queries/[id]/negotiations#GET"));
  }
}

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
    const created = await recordNegotiation(prisma, ctx, id, body as RecordNegotiationInput);

    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/queries/[id]/negotiations#POST"));
  }
}
