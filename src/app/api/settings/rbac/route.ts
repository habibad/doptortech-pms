import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getSystemAdministrationOverview } from "@/modules/users/services/settings-admin.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const overview = await getSystemAdministrationOverview(prisma, ctx);
    return withNoStoreHeaders(jsonSuccess(overview));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/settings/rbac#GET"));
  }
}
