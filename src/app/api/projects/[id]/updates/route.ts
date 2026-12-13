import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { CreateProjectUpdateInput } from "@/modules/projects";
import {
  createProjectUpdate,
  listProjectUpdates,
} from "@/modules/projects/services/project.service";
import { assertValidMutationOrigin, parseJsonBody, withNoStoreHeaders } from "@/server/auth";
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
    const { searchParams } = new URL(request.url);

    const data = await listProjectUpdates(prisma, ctx, {
      projectId: id,
      updateType: (searchParams.get("updateType") || undefined) as never,
      hasBlocker: (searchParams.get("hasBlocker") || undefined) as never,
      search: searchParams.get("search") || undefined,
      page: (searchParams.get("page") || undefined) as never,
      pageSize: (searchParams.get("pageSize") || undefined) as never,
    });
    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/projects/[id]/updates#GET"));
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
    const created = await createProjectUpdate(prisma, ctx, id, body as CreateProjectUpdateInput);
    return withNoStoreHeaders(jsonSuccess(created, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/projects/[id]/updates#POST"));
  }
}
