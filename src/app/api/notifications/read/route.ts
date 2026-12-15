import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { BadRequestError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { markNotificationsReadSchema } from "@/modules/notifications";
import { markMyNotificationsRead } from "@/modules/notifications/services/notification.service";
import { assertValidMutationOrigin, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    let notificationIds: string[] | undefined;
    const raw = await request.text();
    if (raw.trim().length > 0) {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new BadRequestError("Malformed JSON request body.");
      }
      const parsed = parseOrThrow(markNotificationsReadSchema, json);
      notificationIds = parsed.notificationIds;
    }

    const result = await markMyNotificationsRead(prisma, ctx, notificationIds);
    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/read#POST"));
  }
}
