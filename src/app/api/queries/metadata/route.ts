import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getQueryMetadata } from "@/modules/clients/services/query.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const metadata = await getQueryMetadata(prisma, ctx);
    return withNoStoreHeaders(jsonSuccess(metadata));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/queries/metadata#GET"));
  }
}
