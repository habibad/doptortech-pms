import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import {
  assertValidMutationOrigin,
  clearSessionCookieOnResponse,
  extractClientIp,
  readSessionCookieFromHeaders,
  revokeSessionByToken,
  withNoStoreHeaders,
} from "@/server/auth";

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const rawToken = await readSessionCookieFromHeaders();
    const prisma = getPrisma();

    await revokeSessionByToken(prisma, rawToken, {
      reason: "USER_LOGOUT",
      ipAddress: extractClientIp(request),
    });

    const response = jsonSuccess({ loggedOut: true });
    clearSessionCookieOnResponse(response);
    return withNoStoreHeaders(response);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/logout"));
  }
}
