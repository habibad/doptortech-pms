import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { forgotPasswordSchema } from "@/modules/auth";
import {
  assertValidMutationOrigin,
  consumeActionRateLimit,
  extractClientIp,
  normalizeEmail,
  parseJsonBody,
  requestPasswordReset,
  withNoStoreHeaders,
} from "@/server/auth";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(forgotPasswordSchema, body);

    const prisma = getPrisma();
    const ipAddress = extractClientIp(request);

    await Promise.all([
      consumeActionRateLimit(prisma, {
        scope: "fp_ip",
        identifier: ipAddress,
        maxAttempts: 10,
      }),
      consumeActionRateLimit(prisma, {
        scope: "fp_email",
        identifier: normalizeEmail(input.email),
        maxAttempts: 5,
      }),
    ]);

    const result = await requestPasswordReset(prisma, {
      email: input.email,
      ipAddress,
    });

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/forgot-password"));
  }
}
