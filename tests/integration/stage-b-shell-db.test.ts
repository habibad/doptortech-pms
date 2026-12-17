import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { createUserSession, hashPassword } from "@/server/auth";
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

import { GET as membersGet } from "@/app/api/members/route";
import { GET as memberDetailGet } from "@/app/api/members/[id]/route";
import { GET as teamsGet } from "@/app/api/teams/route";
import { GET as teamDetailGet } from "@/app/api/teams/[id]/route";
import { GET as settingsRbacGet } from "@/app/api/settings/rbac/route";
import { GET as employeeKpiGet } from "@/app/api/kpis/employees/[id]/route";

const ORIGIN = "http://localhost:3000";

describe("Phase 2.5 Stage B — PostgreSQL Members, Teams & Settings Route Enforcement", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  let createdTeamId: string | null = null;
  let adminUser: { userId: string; employeeId: string; token: string };
  let pmUser: { userId: string; employeeId: string; token: string };
  let devUser: { userId: string; employeeId: string; token: string };
  let salesUser: { userId: string; employeeId: string; token: string };

  async function seedEmployee(roleCode: RoleCode) {
    const suffix = randomUUID().slice(0, 8);
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const passwordHash = await hashPassword("StageBTest123!");

    const user = await prisma.user.create({
      data: {
        name: `StageB ${roleCode} ${suffix}`,
        email: `stageb-${roleCode.toLowerCase()}-${suffix}@doptortech.local`,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Engineer`,
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });
    createdUserIds.push(user.id);
    const session = await createUserSession(prisma, { userId: user.id });
    return {
      userId: user.id,
      employeeId: user.employee!.id,
      token: session.rawToken,
    };
  }

  function actAs(token: string) {
    activeCookieJar = { doptortech_session: token };
  }

  beforeAll(async () => {
    prisma = createPrismaClient(requireDatabaseUrl());
    adminUser = await seedEmployee("ADMIN_CEO");
    pmUser = await seedEmployee("PROJECT_MANAGER");
    devUser = await seedEmployee("DEVELOPER");
    salesUser = await seedEmployee("SALES_MEMBER");

    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const team = await prisma.team.create({
      data: {
        name: `StageB Core Squad ${randomUUID().slice(0, 6)}`,
        departmentId: dept.id,
        serviceFocus: "Full-Stack Web Engineering",
        isActive: true,
        members: {
          create: {
            employeeId: devUser.employeeId,
          },
        },
      },
    });
    createdTeamId = team.id;
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    if (createdTeamId) {
      await prisma.teamMember.deleteMany({ where: { teamId: createdTeamId } });
      await prisma.team.deleteMany({ where: { id: createdTeamId } });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: createdUserIds } }, { entityId: { in: createdUserIds } }],
        },
      });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("serves real PostgreSQL members safely and enforces directory vs self-profile IDOR checks", async () => {
    // DEVELOPER cannot list directory (403)
    actAs(devUser.token);
    const devDirRes = await membersGet(new Request(`${ORIGIN}/api/members`));
    expect(devDirRes.status).toBe(403);

    // DEVELOPER can read OWN profile UUID
    const devSelfRes = await memberDetailGet(
      new Request(`${ORIGIN}/api/members/${devUser.employeeId}`),
      { params: Promise.resolve({ id: devUser.employeeId }) },
    );
    expect(devSelfRes.status).toBe(200);
    const devSelfJson = await devSelfRes.json();
    expect(devSelfJson.data.employeeId).toBe(devUser.employeeId);
    expect(devSelfJson.data.lastLoginAt).toBeUndefined();
    expect(devSelfJson.data.activeSessionsCount).toBeUndefined();

    // DEVELOPER cannot read another employee's profile (403)
    const devOtherRes = await memberDetailGet(
      new Request(`${ORIGIN}/api/members/${pmUser.employeeId}`),
      { params: Promise.resolve({ id: pmUser.employeeId }) },
    );
    expect(devOtherRes.status).toBe(403);

    // Invalid legacy mock ID returns 422 ValidationError cleanly before DB query
    const invalidRes = await memberDetailGet(
      new Request(`${ORIGIN}/api/members/emp-anik`),
      { params: Promise.resolve({ id: "emp-anik" }) },
    );
    expect(invalidRes.status).toBe(422);

    // PM can read directory with safe DTOs (no sensitive auth fields)
    actAs(pmUser.token);
    const pmDirRes = await membersGet(new Request(`${ORIGIN}/api/members`));
    expect(pmDirRes.status).toBe(200);
    const pmDirJson = await pmDirRes.json();
    expect(pmDirJson.data.items.some((m: { employeeId: string }) => m.employeeId === devUser.employeeId)).toBe(true);
    expect(pmDirJson.data.items[0].lastLoginAt).toBeUndefined();
  });

  it("serves real PostgreSQL teams and enforces UUID & permission boundaries", async () => {
    actAs(salesUser.token);
    const salesTeamsRes = await teamsGet(new Request(`${ORIGIN}/api/teams`));
    expect(salesTeamsRes.status).toBe(403);

    actAs(pmUser.token);
    const pmTeamsRes = await teamsGet(new Request(`${ORIGIN}/api/teams`));
    expect(pmTeamsRes.status).toBe(200);
    const teamsJson = await pmTeamsRes.json();
    const foundTeam = teamsJson.data.teams.find((t: { id: string }) => t.id === createdTeamId);
    expect(foundTeam).toBeDefined();
    expect(foundTeam.members[0].employeeId).toBe(devUser.employeeId);

    const detailRes = await teamDetailGet(
      new Request(`${ORIGIN}/api/teams/${createdTeamId}`),
      { params: Promise.resolve({ id: createdTeamId! }) },
    );
    expect(detailRes.status).toBe(200);

    const badTeamRes = await teamDetailGet(
      new Request(`${ORIGIN}/api/teams/team-eng-web`),
      { params: Promise.resolve({ id: "team-eng-web" }) },
    );
    expect(badTeamRes.status).toBe(422);
  });

  it("serves 6 canonical roles and 19 seeded permissions to ADMIN_CEO only and enforces employee KPI IDOR", async () => {
    actAs(pmUser.token);
    const pmSettingsRes = await settingsRbacGet(new Request(`${ORIGIN}/api/settings/rbac`));
    expect(pmSettingsRes.status).toBe(403);

    actAs(adminUser.token);
    const adminSettingsRes = await settingsRbacGet(new Request(`${ORIGIN}/api/settings/rbac`));
    expect(adminSettingsRes.status).toBe(200);
    const rbacJson = await adminSettingsRes.json();
    expect(rbacJson.data.roles).toHaveLength(6);
    expect(rbacJson.data.permissions).toHaveLength(19);

    // DEVELOPER self KPI succeeds; cross-employee KPI returns 403
    actAs(devUser.token);
    const selfKpiRes = await employeeKpiGet(
      new Request(`${ORIGIN}/api/kpis/employees/${devUser.employeeId}`),
      { params: Promise.resolve({ id: devUser.employeeId }) },
    );
    expect(selfKpiRes.status).toBe(200);

    const otherKpiRes = await employeeKpiGet(
      new Request(`${ORIGIN}/api/kpis/employees/${pmUser.employeeId}`),
      { params: Promise.resolve({ id: pmUser.employeeId }) },
    );
    expect(otherKpiRes.status).toBe(403);
  });
});
