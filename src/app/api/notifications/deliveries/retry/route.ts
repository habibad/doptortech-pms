import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { RetryDeliveryInput } from "@/modules/notifications";
import { triggerAdminDeliveryAction } from "@/modules/notifications/services/notification.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const body = await parseJsonBody(request);
    const result = await triggerAdminDeliveryAction(prisma, ctx, body as RetryDeliveryInput);
    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/notifications/deliveries/retry#POST"));
  }
}
