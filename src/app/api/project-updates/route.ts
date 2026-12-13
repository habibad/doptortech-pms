import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { listProjectUpdates } from "@/modules/projects/services/project.service";
import { withNoStoreHeaders } from "@/server/auth";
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
    const data = await listProjectUpdates(prisma, ctx, {
      projectId: optionalParam(searchParams.get("projectId")),
      updateType: optionalParam(searchParams.get("updateType")) as never,
      hasBlocker: optionalParam(searchParams.get("hasBlocker")) as never,
      search: optionalParam(searchParams.get("search")),
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/project-updates#GET"));
  }
}
