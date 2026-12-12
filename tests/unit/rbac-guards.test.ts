import { describe, expect, it, vi } from "vitest";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import {
  CANONICAL_ROLES,
  PERMISSION_CODES,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  hasRole,
  requireAllPermissions,
  requireAnyPermission,
  requirePermission,
  requireRole,
  resolveAuthorizationContext,
  type AuthorizationContext,
} from "@/server/security";

function buildContext(overrides: Partial<AuthorizationContext> = {}): AuthorizationContext {
  return {
    sessionId: "00000000-0000-0000-0000-000000000101",
    userId: "00000000-0000-0000-0000-000000000102",
    employeeId: "00000000-0000-0000-0000-000000000103",
    name: "Unit Tester",
    email: "unit@doptortech.local",
    designation: "Engineer",
    departmentName: "Engineering",
    roles: ["DEVELOPER"],
    permissions: [PERMISSION_CODES.DELIVERABLES_SUBMIT],
    lastLoginAt: null,
    sessionExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    ...overrides,
  };
}

describe("Stage B RBAC Guards & Permission Matrix Contracts", () => {
  it("enforces strictly six canonical roles and exact 19 seeded permissions", () => {
    expect(CANONICAL_ROLES).toEqual([
      "ADMIN_CEO",
      "PROJECT_ASSIGNER",
      "PROJECT_MANAGER",
      "SALES_MANAGER",
      "SALES_MEMBER",
      "DEVELOPER",
    ]);
    expect(CANONICAL_ROLES).not.toContain("DEVELOPER_MANAGER");
    expect(Object.values(PERMISSION_CODES)).toHaveLength(19);
  });

  it("evaluates single, OR, AND, and fail-closed empty permission predicates accurately", () => {
    const pmContext = buildContext({
      roles: ["PROJECT_MANAGER"],
      permissions: [
        PERMISSION_CODES.PROJECTS_READ_ALL,
        PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
        PERMISSION_CODES.TASKS_MANAGE,
      ],
    });

    expect(hasPermission(pmContext, PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS)).toBe(true);
    expect(hasPermission(pmContext, PERMISSION_CODES.SYSTEM_MANAGE)).toBe(false);
    expect(hasPermission(null, PERMISSION_CODES.PROJECTS_READ_ALL)).toBe(false);

    expect(
      hasAnyPermission(pmContext, [
        PERMISSION_CODES.SYSTEM_MANAGE,
        PERMISSION_CODES.TASKS_MANAGE,
      ]),
    ).toBe(true);
    expect(
      hasAnyPermission(pmContext, [
        PERMISSION_CODES.SYSTEM_MANAGE,
        PERMISSION_CODES.AUDIT_READ,
      ]),
    ).toBe(false);
    expect(hasAnyPermission(pmContext, [])).toBe(false);

    expect(
      hasAllPermissions(pmContext, [
        PERMISSION_CODES.PROJECTS_READ_ALL,
        PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
      ]),
    ).toBe(true);
    expect(
      hasAllPermissions(pmContext, [
        PERMISSION_CODES.PROJECTS_READ_ALL,
        PERMISSION_CODES.PROJECTS_LAUNCH,
      ]),
    ).toBe(false);
    expect(hasAllPermissions(pmContext, [])).toBe(false);

    expect(hasRole(pmContext, "PROJECT_MANAGER")).toBe(true);
    expect(hasRole(pmContext, "ADMIN_CEO")).toBe(false);
  });

  it("prevents ADMIN_CEO from bypassing explicit missing permission checks", async () => {
    const strippedAdmin = buildContext({
      roles: ["ADMIN_CEO"],
      permissions: [PERMISSION_CODES.PROJECTS_READ_ALL], // lacks SYSTEM_MANAGE & AUDIT_READ
    });

    expect(hasPermission(strippedAdmin, PERMISSION_CODES.SYSTEM_MANAGE)).toBe(false);
    await expect(
      requirePermission(strippedAdmin, PERMISSION_CODES.SYSTEM_MANAGE),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      requireAllPermissions(strippedAdmin, [
        PERMISSION_CODES.PROJECTS_READ_ALL,
        PERMISSION_CODES.AUDIT_READ,
      ]),
    ).rejects.toThrow(ForbiddenError);
  });

  it("throws 401 for unauthenticated actors and 403 for insufficient role or permission", async () => {
    const devContext = buildContext();

    await expect(
      requirePermission(null, PERMISSION_CODES.DELIVERABLES_SUBMIT),
    ).rejects.toThrow(UnauthorizedError);
    await expect(
      requireAnyPermission(undefined, [PERMISSION_CODES.DELIVERABLES_SUBMIT]),
    ).rejects.toThrow(UnauthorizedError);
    await expect(
      requireRole(null, ["DEVELOPER"]),
    ).rejects.toThrow(UnauthorizedError);

    await expect(
      requirePermission(devContext, PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      requireRole(devContext, ["PROJECT_MANAGER", "PROJECT_ASSIGNER"]),
    ).rejects.toThrow(ForbiddenError);
  });

  it("fails closed when the database permission lookup fails", async () => {
    const failingDb = {
      user: {
        findUnique: vi.fn().mockRejectedValue(new Error("PostgreSQL connection dropped")),
      },
    } as unknown as Parameters<typeof resolveAuthorizationContext>[0];

    await expect(resolveAuthorizationContext(failingDb, buildContext())).rejects.toThrow(
      /PostgreSQL connection dropped/,
    );
  });
});
