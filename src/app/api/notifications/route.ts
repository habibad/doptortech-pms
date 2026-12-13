import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { listMyNotifications } from "@/modules/notifications/services/notification.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { searchParams } = new URL(request.url);
    const pageSize = Number(searchParams.get("pageSize") ?? "30");

    const data = await listMyNotifications(prisma, ctx, {
      pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 30,
      unreadOnly: searchParams.get("unreadOnly") === "true",
    });
    return withNoStoreHeaders(jsonSuccess(data));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications#GET"));
  }
}
