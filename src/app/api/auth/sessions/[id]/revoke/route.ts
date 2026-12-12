import { connection } from "next/server";
import { z } from "zod";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import {
  assertValidMutationOrigin,
  clearSessionCookieOnResponse,
  extractClientIp,
  parseJsonBody,
  revokeSessionById,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";

const sessionIdSchema = z.string().uuid("Invalid session identifier.");

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);

    const { id } = await context.params;
    const sessionId = parseOrThrow(sessionIdSchema, id);

    // Explicitly accept optional body if provided, without requiring one.
    if (request.headers.get("content-length") && Number(request.headers.get("content-length")) > 0) {
      await parseJsonBody(request);
    }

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
