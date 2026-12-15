import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { UpdateNotificationPreferenceInput } from "@/modules/notifications";
import {
  getMyNotificationPreferences,
  updateMyNotificationPreferences,
} from "@/modules/notifications/services/notification.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const preferences = await getMyNotificationPreferences(prisma, ctx);
    return withNoStoreHeaders(jsonSuccess(preferences));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/preferences#GET"));
  }
}

export async function PUT(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const body = await parseJsonBody(request);
    const updated = await updateMyNotificationPreferences(
      prisma,
      ctx,
      body as UpdateNotificationPreferenceInput,
    );
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/preferences#PUT"));
  }
}
