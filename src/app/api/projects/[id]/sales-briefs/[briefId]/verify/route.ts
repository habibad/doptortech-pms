import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { VerifySalesBriefInput } from "@/modules/projects";
import { verifySalesBrief } from "@/modules/projects/services/project.service";
import { assertValidMutationOrigin, withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; briefId: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id, briefId } = await context.params;

    let body: VerifySalesBriefInput = {};
    try {
      const raw = await request.text();
      if (raw.trim().length > 0) {
        body = JSON.parse(raw) as VerifySalesBriefInput;
      }
    } catch {
      // Allow empty POST body
    }

    const updated = await verifySalesBrief(prisma, ctx, id, briefId, body);
    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(
      jsonError(error, "api/projects/[id]/sales-briefs/[briefId]/verify#POST"),
    );
  }
}
