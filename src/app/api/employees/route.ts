import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import type { OnboardEmployeeInput } from "@/modules/users";
import {
  listEmployees,
  onboardEmployee,
} from "@/modules/users/services/employee-management.service";
import {
  assertValidMutationOrigin,
  parseJsonBody,
  withNoStoreHeaders,
} from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export async function GET(request: Request) {
  await connection();

  try {
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const { searchParams } = new URL(request.url);
    const result = await listEmployees(prisma, ctx, {
      search: optionalParam(searchParams.get("search")),
      role: optionalParam(searchParams.get("role")) as never,
      departmentId: optionalParam(searchParams.get("departmentId")),
      status: (optionalParam(searchParams.get("status")) ?? "all") as never,
      page: optionalParam(searchParams.get("page")) as never,
      pageSize: optionalParam(searchParams.get("pageSize")) as never,
    });

    return withNoStoreHeaders(jsonSuccess(result));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/employees#GET"));
  }
}

export async function POST(request: Request) {
  await connection();

  try {
    assertValidMutationOrigin(request);
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);

    const body = await parseJsonBody(request);
    const result = await onboardEmployee(prisma, ctx, body as OnboardEmployeeInput);

    return withNoStoreHeaders(jsonSuccess(result, 201));
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/employees#POST"));
  }
}
