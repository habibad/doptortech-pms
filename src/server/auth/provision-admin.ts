import "server-only";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { writeSecurityAuditLog } from "@/server/auth/audit";
import { hashPassword } from "@/server/auth/password";
import { normalizeEmail } from "@/server/auth/tokens";

export interface ProvisionInitialAdminInput {
  name: string;
  email: string;
  password: string;
  designation?: string;
}

export interface ProvisionInitialAdminResult {
  userId: string;
  employeeId: string;
  email: string;
  name: string;
  roleCode: RoleCode;
}

/**
 * Atomically provisions the single initial `ADMIN_CEO` account and matching `Employee` profile.
 * Aborts if an active `ADMIN_CEO` already exists, using row-level `FOR UPDATE` locking on the
 * canonical `ADMIN_CEO` role row so concurrent runs cannot create duplicate initial admins.
 */
export async function provisionInitialAdmin(
  db: PrismaClient,
  input: ProvisionInitialAdminInput,
): Promise<ProvisionInitialAdminResult> {
  const { z } = await import("zod");
  const { parseOrThrow, emailSchema } = await import("@/lib/validations");
  const { strongPasswordSchema } = await import("@/modules/auth");

  const parsed = parseOrThrow(
    z.object({
      email: emailSchema,
      password: strongPasswordSchema,
      name: z.string().trim().min(2, "Name must be at least 2 characters.").max(150),
      designation: z
        .string()
        .trim()
        .min(2, "Designation must be at least 2 characters.")
        .max(150)
        .optional(),
    }),
    input,
  );

  const email = normalizeEmail(parsed.email);
  const name = parsed.name;
  const designation = parsed.designation ?? "Chief Executive Officer";
  const passwordHash = await hashPassword(parsed.password);

  return db.$transaction(async (tx) => {
    const lockedRoles = await tx.$queryRaw<Array<{ id: string; code: RoleCode }>>`
      SELECT "id", "code"
      FROM "roles"
      WHERE "code" = 'ADMIN_CEO'
      FOR UPDATE
    `;

    const adminRole = lockedRoles[0];
    if (!adminRole) {
      throw new NotFoundError(
        "Canonical ADMIN_CEO role was not found. Run `npm run db:seed` before provisioning an admin.",
      );
    }

    const existingAdminCount = await tx.userRole.count({
      where: {
        roleId: adminRole.id,
        user: { isActive: true },
      },
    });

    if (existingAdminCount > 0) {
      throw new ConflictError(
        "An active ADMIN_CEO account already exists. Initial admin provisioning aborted.",
      );
    }

    const existingEmail = await tx.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingEmail) {
      throw new ConflictError("A user account with this email already exists.");
    }

    const executiveDept = await tx.department.findFirst({
      where: { name: "Executive", isActive: true },
      select: { id: true },
    });

    if (!executiveDept) {
      throw new NotFoundError(
        "Executive department was not found. Run `npm run db:seed` before provisioning an admin.",
      );
    }

    const user = await tx.user.create({
      data: {
        name,
        email,
        passwordHash,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    await tx.userRole.create({
      data: {
        userId: user.id,
        roleId: adminRole.id,
      },
    });

    const employee = await tx.employee.create({
      data: {
        userId: user.id,
        departmentId: executiveDept.id,
        designation,
        employmentType: "FULL_TIME",
        joinedAt: new Date(),
        isActive: true,
      },
      select: { id: true },
    });

    await writeSecurityAuditLog(tx, {
      actorId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "AUTH_ADMIN_PROVISIONED",
      newValues: {
        email: user.email,
        roleCode: RoleCode.ADMIN_CEO,
        employeeId: employee.id,
      },
    });

    return {
      userId: user.id,
      employeeId: employee.id,
      email: user.email,
      name: user.name,
      roleCode: RoleCode.ADMIN_CEO,
    };
  });
}
