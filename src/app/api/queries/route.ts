import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateQueryInput } from "@/modules/clients";
import { createQuery, listQueries } from "@/modules/clients/services/query.service";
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
    const result = await listQueries(prisma, ctx, {
      search: optionalParam(searchParams.get("search")),
      status: optionalParam(searchParams.get("status")) as never,
      leadSourceId: optionalParam(searchParams.get("leadSourceId")),
      sourceProfileName: optionalParam(searchParams.get("sourceProfileName")),
      clientId: optionalParam(searchParams.get("clientId")),
      assignedEmployeeId: optionalParam(searchParams.get("assignedEmployeeId")),
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/queries#GET"));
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
    const created = await createQuery(prisma, ctx, body as CreateQueryInput);

    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/queries#POST"));
  }
}
