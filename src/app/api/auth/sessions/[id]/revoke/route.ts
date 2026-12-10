import { connection } from "next/server";
import { z } from "zod";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import {
  assertValidMutationOrigin,
  clearSessionCookieOnResponse,
  extractClientIp,
  getCurrentAuthenticatedUser,
  revokeSessionById,
  withNoStoreHeaders,
} from "@/server/auth";

const sessionIdSchema = z.string().uuid("Invalid session identifier.");

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await getCurrentAuthenticatedUser(prisma);

    if (!actor) {
      throw new UnauthorizedError("Authentication is required.");
    }

    const { id } = await context.params;
    const sessionId = parseOrThrow(sessionIdSchema, id);

    const result = await revokeSessionById(prisma, {
      sessionId,
      actor,
      ipAddress: extractClientIp(request),
    });

    const response = jsonSuccess({
      sessionId: result.sessionId,
      revoked: true,
      alreadyRevoked: result.alreadyRevoked,
      revokedAt: result.revokedAt,
    });

    if (result.sessionId === actor.sessionId) {
      clearSessionCookieOnResponse(response);
    }

    return withNoStoreHeaders(response);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/sessions/revoke"));
  }
}
