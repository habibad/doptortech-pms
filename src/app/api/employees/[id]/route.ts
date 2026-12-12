import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { UpdateEmployeeProfileInput } from "@/modules/users";
import {
  getEmployeeById,
  updateEmployeeProfile,
} from "@/modules/users/services/employee-management.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { id } = await context.params;

    const employee = await getEmployeeById(prisma, ctx, id);
    return withNoStoreHeaders(jsonSuccess(employee));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/employees/[id]#GET"));
  }
}

export async function PATCH(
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
    const updated = await updateEmployeeProfile(
      prisma,
      ctx,
      id,
      body as UpdateEmployeeProfileInput,
    );

    return withNoStoreHeaders(jsonSuccess(updated));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/employees/[id]#PATCH"));
  }
}
