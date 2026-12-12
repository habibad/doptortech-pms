import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { parseOrThrow } from "@/lib/validations";
import { updateEmployeeRolesSchema } from "@/modules/users";
import { updateEmployeeRoles } from "@/modules/users/services/employee-management.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id } = await context.params;

    const body = await parseJsonBody(request);
    const input = parseOrThrow(updateEmployeeRolesSchema, body);
    const result = await updateEmployeeRoles(prisma, ctx, id, input);

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/employees/[id]/roles#PUT"));
  }
}
