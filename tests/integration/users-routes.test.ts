import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { hashPassword } from "@/server/auth/password";
import { createPrismaClient } from "@/server/database/prisma-client";

let activeCookieJar: Record<string, string> = {};

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = activeCookieJar[name];
      return value ? { name, value } : undefined;
    },
  })),
}));

import { GET as auditLogsGet } from "@/app/api/audit-logs/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as sessionGet } from "@/app/api/auth/session/route";
import { GET as employeeDetailGet, PATCH as employeeDetailPatch } from "@/app/api/employees/[id]/route";
import { PUT as employeeRolesPut } from "@/app/api/employees/[id]/roles/route";
import { PATCH as employeeStatusPatch } from "@/app/api/employees/[id]/status/route";
import { GET as employeesMetadataGet } from "@/app/api/employees/metadata/route";
import { GET as employeesGet, POST as employeesPost } from "@/app/api/employees/route";
import { createRateLimitBucketKey } from "@/server/auth/tokens";

const TEST_DOMAIN = "stage-c-routes-test.doptortech.local";
const ORIGIN = "http://localhost:3000";

function applySetCookie(response: Response) {
  const rawSetCookie = response.headers.get("set-cookie");
  if (!rawSetCookie) return;
  const firstPair = rawSetCookie.split(";")[0];
  if (!firstPair) return;
  const eqIdx = firstPair.indexOf("=");
  if (eqIdx === -1) return;
  const name = firstPair.slice(0, eqIdx).trim();
  const value = firstPair.slice(eqIdx + 1).trim();
  if (!value || rawSetCookie.toLowerCase().includes("max-age=0")) {
    delete activeCookieJar[name];
  } else {
    activeCookieJar[name] = value;
  }
}

describe("Stage C Employee Management & Audit Route Handlers", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdEmployeeIds: string[] = [];
  const createdBucketKeys: string[] = [];

  async function seedUser(roleCode: RoleCode, password = "RouteStageCPass1!") {
    const suffix = randomUUID().slice(0, 8);
    const email = `rc-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword(password);
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `Route User ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: "Stage C Route Tester",
            employmentType: "FULL_TIME",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    if (created.employee) createdEmployeeIds.push(created.employee.id);
    createdBucketKeys.push(
      createRateLimitBucketKey("email", email),
      createRateLimitBucketKey("email_ip", `${email}|untrusted-proxy-peer`),
      createRateLimitBucketKey("ip", "untrusted-proxy-peer"),
    );

    return {
      userId: created.id,
      employeeId: created.employee!.id,
      departmentId: dept.id,
      email,
      password,
    };
  }

  async function signInAs(email: string, password: string) {
    activeCookieJar = {};
    const res = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    if (createdBucketKeys.length > 0) {
      await prisma.authRateLimit.deleteMany({
        where: { bucketKey: { in: createdBucketKeys } },
      });
    }
    if (createdUserIds.length > 0 || createdEmployeeIds.length > 0) {
      const entityIds = [...createdUserIds, ...createdEmployeeIds];
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: { in: createdUserIds } }, { entityId: { in: entityIds } }] },
      });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("rejects unauthenticated (401), forged non-admin (403), and cross-site origin mutations", async () => {
    const dev = await seedUser("DEVELOPER");

    // 401 when unauthenticated
    const unauthList = await employeesGet(new Request(`${ORIGIN}/api/employees`));
    expect(unauthList.status).toBe(401);
    const unauthAudit = await auditLogsGet(new Request(`${ORIGIN}/api/audit-logs`));
    expect(unauthAudit.status).toBe(401);

    // Sign in as DEVELOPER; send spoofed client headers claiming ADMIN_CEO
    await signInAs(dev.email, dev.password);

    const devMeta = await employeesMetadataGet(
      new Request(`${ORIGIN}/api/employees/metadata`, {
        headers: { "x-role": "ADMIN_CEO", "x-preview-role": "ADMIN_CEO" },
      }),
    );
    expect(devMeta.status).toBe(403);

    const devCreate = await employeesPost(
      new Request(`${ORIGIN}/api/employees`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
          "x-role": "ADMIN_CEO",
        },
        body: JSON.stringify({
          name: "Should Fail",
          email: `forged-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
          departmentId: dev.departmentId,
          designation: "Dev",
          roleCodes: ["DEVELOPER"],
          credentialMode: "INITIAL_PASSWORD",
          initialPassword: "StrongPassword1!",
        }),
      }),
    );
    expect(devCreate.status).toBe(403);

    const devAudit = await auditLogsGet(new Request(`${ORIGIN}/api/audit-logs`));
    expect(devAudit.status).toBe(403);
  });

  it("supports full admin onboarding, listing, profile/role updates, deactivation session revocation, and audit log querying", async () => {
    const admin = await seedUser("ADMIN_CEO");
    await signInAs(admin.email, admin.password);

    // Cross-site POST rejected even for authenticated ADMIN_CEO
    const crossSiteCreate = await employeesPost(
      new Request(`${ORIGIN}/api/employees`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          host: "localhost:3000",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(crossSiteCreate.status).toBe(403);

    // Metadata
    const metaRes = await employeesMetadataGet(new Request(`${ORIGIN}/api/employees/metadata`));
    expect(metaRes.status).toBe(200);
    const metaJson = (await metaRes.json()) as { data: { roles: Array<{ code: string }> } };
    expect(metaJson.data.roles.map((r) => r.code).sort()).toEqual([
      "ADMIN_CEO",
      "DEVELOPER",
      "PROJECT_ASSIGNER",
      "PROJECT_MANAGER",
      "SALES_MANAGER",
      "SALES_MEMBER",
    ]);

    // Onboard new employee
    const targetEmail = `created-via-api-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`;
    createdBucketKeys.push(
      createRateLimitBucketKey("email", targetEmail),
      createRateLimitBucketKey("email_ip", `${targetEmail}|untrusted-proxy-peer`),
    );

    const createRes = await employeesPost(
      new Request(`${ORIGIN}/api/employees`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          name: "API Onboarded Engineer",
          email: targetEmail,
          departmentId: admin.departmentId,
          designation: "Platform Engineer",
          employmentType: "FULL_TIME",
          roleCodes: ["DEVELOPER"],
          credentialMode: "INITIAL_PASSWORD",
          initialPassword: "OnboardedPass123!",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createJson = (await createRes.json()) as {
      data: { employee: { employeeId: string; userId: string } };
    };
    const targetEmpId = createJson.data.employee.employeeId;
    const targetUserId = createJson.data.employee.userId;
    createdEmployeeIds.push(targetEmpId);
    createdUserIds.push(targetUserId);
    expect(JSON.stringify(createJson)).not.toContain("passwordHash");
    expect(JSON.stringify(createJson)).not.toContain("OnboardedPass123!");

    // Detail + Profile PATCH
    const detailRes = await employeeDetailGet(
      new Request(`${ORIGIN}/api/employees/${targetEmpId}`),
      { params: Promise.resolve({ id: targetEmpId }) },
    );
    expect(detailRes.status).toBe(200);

    const patchRes = await employeeDetailPatch(
      new Request(`${ORIGIN}/api/employees/${targetEmpId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          name: "API Updated Engineer",
          departmentId: admin.departmentId,
          designation: "Staff Engineer",
          employmentType: "CONTRACT",
        }),
      }),
      { params: Promise.resolve({ id: targetEmpId }) },
    );
    expect(patchRes.status).toBe(200);

    // Role PUT
    const rolePutRes = await employeeRolesPut(
      new Request(`${ORIGIN}/api/employees/${targetEmpId}/roles`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ roleCodes: ["PROJECT_MANAGER", "DEVELOPER"], reason: "Promotion" }),
      }),
      { params: Promise.resolve({ id: targetEmpId }) },
    );
    expect(rolePutRes.status).toBe(200);

    // Target logs in in another cookie jar, then admin deactivates target -> target session must return 401
    const adminCookieSnapshot = { ...activeCookieJar };
    await signInAs(targetEmail, "OnboardedPass123!");
    const targetCookieSnapshot = { ...activeCookieJar };

    activeCookieJar = { ...adminCookieSnapshot };
    const deactivateRes = await employeeStatusPatch(
      new Request(`${ORIGIN}/api/employees/${targetEmpId}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ isActive: false, reason: "Account suspended" }),
      }),
      { params: Promise.resolve({ id: targetEmpId }) },
    );
    expect(deactivateRes.status).toBe(200);
    const deactivateJson = (await deactivateRes.json()) as {
      data: { revokedSessionsCount: number };
    };
    expect(deactivateJson.data.revokedSessionsCount).toBeGreaterThanOrEqual(1);

    // Verify revoked target session evaluates as unauthenticated on /api/auth/session and 401 on protected routes
    activeCookieJar = { ...targetCookieSnapshot };
    const staleSessionRes = await sessionGet();
    expect(staleSessionRes.status).toBe(200);
    const staleSessionJson = (await staleSessionRes.json()) as {
      data: { authenticated: boolean; user: unknown };
    };
    expect(staleSessionJson.data.authenticated).toBe(false);
    expect(staleSessionJson.data.user).toBeNull();

    const staleProtectedRes = await employeesGet(new Request(`${ORIGIN}/api/employees`));
    expect(staleProtectedRes.status).toBe(401);

    // Restore admin cookies & query audit logs
    activeCookieJar = { ...adminCookieSnapshot };
    const auditRes = await auditLogsGet(
      new Request(`${ORIGIN}/api/audit-logs?action=RBAC_ROLE_CHANGED`),
    );
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as {
      data: { items: Array<{ entityId: string; action: string }> };
    };
    expect(auditJson.data.items.some((entry) => entry.entityId === targetUserId)).toBe(true);
  });
});
