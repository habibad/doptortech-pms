import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateProposalInput } from "@/modules/sales";
import { createProposal, listProposals } from "@/modules/sales/services/proposal.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const { searchParams } = new URL(request.url);
    const result = await listProposals(prisma, ctx, {
      search: optionalParam(searchParams.get("search")),
      status: optionalParam(searchParams.get("status")) as never,
      queryId: optionalParam(searchParams.get("queryId")),
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/proposals#GET"));
  }
}

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const body = await parseJsonBody(request);
    const created = await createProposal(prisma, ctx, body as CreateProposalInput);

    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/proposals#POST"));
  }
}
