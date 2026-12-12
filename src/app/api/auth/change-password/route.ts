import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { changePasswordSchema } from "@/modules/auth";
import {
  assertValidMutationOrigin,
  changeUserPassword,
  clearSessionCookieOnResponse,
  extractClientIp,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const currentUser = await requireAuthenticatedUser(prisma);

    const body = await parseJsonBody(request);
    const input = parseOrThrow(changePasswordSchema, body);

    const result = await changeUserPassword(prisma, {
      userId: currentUser.userId,
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
      ipAddress: extractClientIp(request),
    });

    const response = jsonSuccess({
      passwordChanged: true,
      requiresReauthentication: true,
      revokedSessionsCount: result.revokedSessionsCount,
    });

    clearSessionCookieOnResponse(response);
    return withNoStoreHeaders(response);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/change-password"));
  }
}
