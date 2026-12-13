import { connection } from "next/server";
import { z } from "zod";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { markMyNotificationsRead } from "@/modules/notifications/services/notification.service";
import { assertValidMutationOrigin, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

const markReadSchema = z.object({
  notificationIds: z.array(idSchema).optional(),
});

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    let notificationIds: string[] | undefined;
    try {
      const raw = await request.text();
      if (raw.trim().length > 0) {
        const parsed = parseOrThrow(markReadSchema, JSON.parse(raw));
        notificationIds = parsed.notificationIds;
      }
    } catch {
      // Allow empty body to mark all read
    }

    const result = await markMyNotificationsRead(prisma, ctx, notificationIds);
    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/read#POST"));
  }
}
