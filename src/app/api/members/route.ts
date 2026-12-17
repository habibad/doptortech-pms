import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { listMemberDirectory } from "@/modules/users/services/member-directory.service";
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

    const result = await listMemberDirectory(prisma, ctx, {
      search: optionalParam(searchParams.get("search")),
      departmentId: optionalParam(searchParams.get("departmentId")),
    });
    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/members#GET"));
  }
}
