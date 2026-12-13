import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateClientCommunicationInput } from "@/modules/communications";
import {
  createClientCommunication,
  listClientCommunications,
} from "@/modules/communications/services/communication.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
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
    const data = await listClientCommunications(prisma, ctx, {
      projectId: optionalParam(searchParams.get("projectId")),
      queryId: optionalParam(searchParams.get("queryId")),
      clientId: optionalParam(searchParams.get("clientId")),
      channel: optionalParam(searchParams.get("channel")) as never,
      direction: optionalParam(searchParams.get("direction")) as never,
      followUpState: (optionalParam(searchParams.get("followUpState")) as never) ?? "all",
      search: optionalParam(searchParams.get("search")),
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/communications/interactions#GET"));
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
    const created = await createClientCommunication(
      prisma,
      ctx,
      body as CreateClientCommunicationInput,
    );
    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/communications/interactions#POST"));
  }
}
