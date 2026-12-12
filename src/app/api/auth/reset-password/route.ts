import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { resetPasswordSchema } from "@/modules/auth";
import {
  assertValidMutationOrigin,
  clearSessionCookieOnResponse,
  consumeActionRateLimit,
  extractClientIp,
  parseJsonBody,
  resetPasswordWithToken,
  withNoStoreHeaders,
} from "@/server/auth";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(resetPasswordSchema, body);

    const prisma = getPrisma();
    const ipAddress = extractClientIp(request);

    await consumeActionRateLimit(prisma, {
      scope: "rp_ip",
      identifier: ipAddress,
      maxAttempts: 10,
    });

    const result = await resetPasswordWithToken(prisma, {
      token: input.token,
      newPassword: input.newPassword,
      ipAddress,
    });

    const response = jsonSuccess({
      passwordReset: true,
      revokedSessionsCount: result.revokedSessionsCount,
    });

    clearSessionCookieOnResponse(response);
    return withNoStoreHeaders(response);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/reset-password"));
  }
}
