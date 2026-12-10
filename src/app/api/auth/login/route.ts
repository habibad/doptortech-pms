import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { loginSchema } from "@/modules/auth";
import {
  assertValidMutationOrigin,
  extractClientIp,
  loginWithPassword,
  parseJsonBody,
  setSessionCookieOnResponse,
  withNoStoreHeaders,
} from "@/server/auth";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(loginSchema, body);

    const prisma = getPrisma();
    const result = await loginWithPassword(prisma, {
      email: input.email,
      password: input.password,
      ipAddress: extractClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });

    const response = jsonSuccess({ user: result.user });
    setSessionCookieOnResponse(response, result.rawToken, result.expiresAt);
    return withNoStoreHeaders(response);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/login"));
  }
}
