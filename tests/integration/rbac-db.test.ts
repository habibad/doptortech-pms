import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError, ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { createUserSession, hashPassword, revokeSessionById } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import {
  PERMISSION_CODES,
  assertCanAccessProject,
  assertCanAccessTask,
  assertCanAssignDevelopers,
  assertCanAssignManagers,
  assertCanAssignSalesMember,
  assertCanLaunchProject,
  assertCanRevokeSession,
  assertCanSubmitDeliverable,
  assertCanVerifySalesBrief,
  hasPermission,
  requirePermission,
  resolveAuthorizationContext,
} from "@/server/security";

const TEST_DOMAIN = "rbac-stage-b-test.doptortech.local";

describe("Stage B PostgreSQL RBAC & Business Authority Policies", () => {
  let prisma: PrismaClient;
  const userIds: string[] = [];
  const employeeIds: string[] = [];
  const projectIds: string[] = [];
  const taskIds: string[] = [];
  const dealIds: string[] = [];
  const proposalIds: string[] = [];
  const queryIds: string[] = [];
  const clientIds: string[] = [];

  async function seedActor(roleCodes: RoleCode[], options: {
    userActive?: boolean;
    employeeActive?: boolean;
  } = {}) {
    const suffix = randomUUID().slice(0, 8);
    const email = `rbac-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("RbacTestPass123");
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const roles = await prisma.role.findMany({
      where: { code: { in: roleCodes } },
      select: { id: true, code: true },
    });

    const user = await prisma.user.create({
      data: {
        name: `RBAC User ${suffix}`,
        email,
        passwordHash,
        isActive: options.userActive ?? true,
        userRoles: {
          create: roles.map((r) => ({ roleId: r.id })),
        },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `Test ${roleCodes.join("+") || "Unassigned"}`,
            joinedAt: new Date(),
            isActive: options.employeeActive ?? true,
          },
        },
      },
      include: { employee: true },
    });

    userIds.push(user.id);
    if (user.employee) {
      employeeIds.push(user.employee.id);
    }

    const session = await createUserSession(prisma, { userId: user.id });
    const sessionUser = {
      sessionId: session.sessionId,
      userId: user.id,
      employeeId: user.employee?.id ?? null,
      name: user.name,
      email: user.email,
      designation: user.employee?.designation ?? null,
      departmentName: dept.name,
      roles: roleCodes,
      lastLoginAt: null,
      sessionExpiresAt: session.expiresAt.toISOString(),
    };

    return { user, employee: user.employee!, session, sessionUser };
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  afterAll(async () => {
    if (taskIds.length > 0) {
      await prisma.taskAssignment.deleteMany({ where: { taskId: { in: taskIds } } });
      await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
    }
    if (projectIds.length > 0) {
      await prisma.projectAssignment.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    }
    if (dealIds.length > 0) {
      await prisma.deal.deleteMany({ where: { id: { in: dealIds } } });
    }
    if (proposalIds.length > 0) {
      await prisma.proposal.deleteMany({ where: { id: { in: proposalIds } } });
    }
    if (queryIds.length > 0) {
      await prisma.clientQuery.deleteMany({ where: { id: { in: queryIds } } });
    }
    if (clientIds.length > 0) {
      await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    }
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: userIds } }, { entityId: { in: userIds } }],
        },
      });
      await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
  });

  it("loads exact seeded database permissions for all six canonical roles and supports multi-role union", async () => {
    const admin = await seedActor([RoleCode.ADMIN_CEO]);
    const assigner = await seedActor([RoleCode.PROJECT_ASSIGNER]);
    const pm = await seedActor([RoleCode.PROJECT_MANAGER]);
    const sm = await seedActor([RoleCode.SALES_MANAGER]);
    const sales = await seedActor([RoleCode.SALES_MEMBER]);
    const dev = await seedActor([RoleCode.DEVELOPER]);
    const multi = await seedActor([RoleCode.PROJECT_MANAGER, RoleCode.SALES_MEMBER]);

    const adminCtx = await resolveAuthorizationContext(prisma, admin.sessionUser);
    expect(adminCtx.permissions).toHaveLength(19);

    const assignerCtx = await resolveAuthorizationContext(prisma, assigner.sessionUser);
    expect(assignerCtx.permissions).toEqual(
      expect.arrayContaining([
        PERMISSION_CODES.PROJECTS_LAUNCH,
        PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
        PERMISSION_CODES.PROJECTS_READ_ALL,
        PERMISSION_CODES.QUERIES_READ,
      ]),
    );
    expect(hasPermission(assignerCtx, PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS)).toBe(false);

    const pmCtx = await resolveAuthorizationContext(prisma, pm.sessionUser);
    expect(hasPermission(pmCtx, PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS)).toBe(true);
    expect(hasPermission(pmCtx, PERMISSION_CODES.TASKS_MANAGE)).toBe(true);
    expect(hasPermission(pmCtx, PERMISSION_CODES.PROJECTS_LAUNCH)).toBe(false);

    const smCtx = await resolveAuthorizationContext(prisma, sm.sessionUser);
    expect(hasPermission(smCtx, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER)).toBe(true);
    expect(hasPermission(smCtx, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF)).toBe(true);

    const salesCtx = await resolveAuthorizationContext(prisma, sales.sessionUser);
    expect(hasPermission(salesCtx, PERMISSION_CODES.PROJECTS_READ_ALL)).toBe(true);
    expect(hasPermission(salesCtx, PERMISSION_CODES.HANDOVERS_SUBMIT)).toBe(true);
    expect(hasPermission(salesCtx, PERMISSION_CODES.PROJECTS_LAUNCH)).toBe(false);

    const devCtx = await resolveAuthorizationContext(prisma, dev.sessionUser);
    expect(devCtx.permissions).toEqual([PERMISSION_CODES.DELIVERABLES_SUBMIT]);

    const multiCtx = await resolveAuthorizationContext(prisma, multi.sessionUser);
    expect(hasPermission(multiCtx, PERMISSION_CODES.TASKS_MANAGE)).toBe(true);
    expect(hasPermission(multiCtx, PERMISSION_CODES.HANDOVERS_SUBMIT)).toBe(true);
  }, 20_000);

  it("rejects zero-role accounts, inactive users, and inactive employees", async () => {
    const noRole = await seedActor([]);
    await expect(resolveAuthorizationContext(prisma, noRole.sessionUser)).rejects.toThrow(
      ForbiddenError,
    );

    const disabledUser = await seedActor([RoleCode.DEVELOPER], { userActive: false });
    await expect(resolveAuthorizationContext(prisma, disabledUser.sessionUser)).rejects.toThrow(
      UnauthorizedError,
    );

    const disabledEmployee = await seedActor([RoleCode.SALES_MEMBER], { employeeActive: false });
    await expect(
      resolveAuthorizationContext(prisma, disabledEmployee.sessionUser),
    ).rejects.toThrow(UnauthorizedError);
  }, 15_000);

  it("enforces project launch, manager/developer/sales assignment authority, and resource-level project/task access", async () => {
    const assigner = await seedActor([RoleCode.PROJECT_ASSIGNER]);
    const assignedPm = await seedActor([RoleCode.PROJECT_MANAGER]);
    const unassignedPm = await seedActor([RoleCode.PROJECT_MANAGER]);
    const assignedSm = await seedActor([RoleCode.SALES_MANAGER]);
    const unassignedSm = await seedActor([RoleCode.SALES_MANAGER]);
    const salesMember = await seedActor([RoleCode.SALES_MEMBER]);
    const assignedDev = await seedActor([RoleCode.DEVELOPER]);
    const unassignedDev = await seedActor([RoleCode.DEVELOPER]);

    const [
      assignerCtx,
      assignedPmCtx,
      unassignedPmCtx,
      assignedSmCtx,
      unassignedSmCtx,
      salesCtx,
      assignedDevCtx,
      unassignedDevCtx,
    ] = await Promise.all([
      resolveAuthorizationContext(prisma, assigner.sessionUser),
      resolveAuthorizationContext(prisma, assignedPm.sessionUser),
      resolveAuthorizationContext(prisma, unassignedPm.sessionUser),
      resolveAuthorizationContext(prisma, assignedSm.sessionUser),
      resolveAuthorizationContext(prisma, unassignedSm.sessionUser),
      resolveAuthorizationContext(prisma, salesMember.sessionUser),
      resolveAuthorizationContext(prisma, assignedDev.sessionUser),
      resolveAuthorizationContext(prisma, unassignedDev.sessionUser),
    ]);

    const suffix = randomUUID().slice(0, 6);
    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const todoStatus = await prisma.taskStatus.findUniqueOrThrow({ where: { code: "TODO" } });

    const client = await prisma.client.create({
      data: {
        companyName: `RBAC Policy Client ${suffix}`,
        clientType: "ENTERPRISE",
        country: "Bangladesh",
      },
    });
    clientIds.push(client.id);

    const query = await prisma.clientQuery.create({
      data: {
        queryCode: `QRY-RBAC-${suffix}`,
        clientId: client.id,
        leadSourceId: leadSource.id,
        subject: "RBAC Policy Deal Query",
        requirements: "Scoped RBAC test",
        estimatedBudget: 5000,
        receivedAt: new Date(),
      },
    });
    queryIds.push(query.id);

    const proposal = await prisma.proposal.create({
      data: {
        proposalCode: `PRP-RBAC-${suffix}`,
        queryId: query.id,
        createdById: salesMember.employee.id,
        totalAmount: 5000,
        status: "ACCEPTED",
      },
    });
    proposalIds.push(proposal.id);

    const confirmedDeal = await prisma.deal.create({
      data: {
        dealCode: `DL-RBAC-${suffix}`,
        queryId: query.id,
        acceptedProposalId: proposal.id,
        confirmedBudget: 5000,
        status: "CONFIRMED",
        confirmedAt: new Date(),
      },
    });
    dealIds.push(confirmedDeal.id);

    // Unconfirmed second query/proposal/deal check
    const queryPending = await prisma.clientQuery.create({
      data: {
        queryCode: `QRY-PND-${suffix}`,
        clientId: client.id,
        leadSourceId: leadSource.id,
        subject: "Pending Scope Query",
        requirements: "Pending test",
        estimatedBudget: 2500,
        receivedAt: new Date(),
      },
    });
    queryIds.push(queryPending.id);

    const proposalPending = await prisma.proposal.create({
      data: {
        proposalCode: `PRP-PND-${suffix}`,
        queryId: queryPending.id,
        createdById: salesMember.employee.id,
        totalAmount: 2500,
        status: "ACCEPTED",
      },
    });
    proposalIds.push(proposalPending.id);

    const pendingDeal = await prisma.deal.create({
      data: {
        dealCode: `DL-PND-${suffix}`,
        queryId: queryPending.id,
        acceptedProposalId: proposalPending.id,
        confirmedBudget: 2500,
        status: "PENDING_SCOPE",
        confirmedAt: new Date(),
      },
    });
    dealIds.push(pendingDeal.id);

    const project = await prisma.project.create({
      data: {
        projectCode: `PRJ-RBAC-${suffix}`,
        clientId: client.id,
        dealId: confirmedDeal.id,
        launchedById: assigner.employee.id,
        title: "RBAC Policy Verification Project",
        description: "Test project",
        budget: 5000,
        launchDate: new Date(),
        deadline: new Date(Date.now() + 14 * 86400_000),
      },
    });
    projectIds.push(project.id);

    await prisma.projectAssignment.createMany({
      data: [
        {
          projectId: project.id,
          employeeId: assignedPm.employee.id,
          assignedById: assigner.employee.id,
          assignmentRole: "PROJECT_MANAGER",
        },
        {
          projectId: project.id,
          employeeId: assignedSm.employee.id,
          assignedById: assigner.employee.id,
          assignmentRole: "SALES_MANAGER",
        },
        {
          projectId: project.id,
          employeeId: assignedDev.employee.id,
          assignedById: assignedPm.employee.id,
          assignmentRole: "PRIMARY_DEVELOPER",
        },
      ],
    });

    const task = await prisma.task.create({
      data: {
        taskCode: `TSK-RBAC-${suffix}`,
        projectId: project.id,
        statusId: todoStatus.id,
        title: "RBAC Task",
        description: "Verify resource scoping",
        deadline: new Date(Date.now() + 7 * 86400_000),
      },
    });
    taskIds.push(task.id);

    await prisma.taskAssignment.create({
      data: {
        taskId: task.id,
        employeeId: assignedDev.employee.id,
        assignedById: assignedPm.employee.id,
        contributionShare: 100,
      },
    });

    // Launch & Manager Assignment Authority
    await expect(
      assertCanLaunchProject(prisma, assignerCtx, confirmedDeal.id),
    ).resolves.toBeUndefined();
    await expect(
      assertCanLaunchProject(prisma, assignerCtx, pendingDeal.id),
    ).rejects.toThrow(ConflictError);
    await expect(
      assertCanLaunchProject(prisma, salesCtx, confirmedDeal.id),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      assertCanLaunchProject(prisma, assignedDevCtx, confirmedDeal.id),
    ).rejects.toThrow(ForbiddenError);
    await expect(assertCanAssignManagers(prisma, assignerCtx, project.id)).resolves.toBeUndefined();
    await expect(assertCanAssignManagers(prisma, assignedPmCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );

    // Developer Assignment Authority (ONLY assigned Project Manager)
    await expect(
      assertCanAssignDevelopers(prisma, assignedPmCtx, project.id),
    ).resolves.toBeUndefined();
    await expect(assertCanAssignDevelopers(prisma, unassignedPmCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(assertCanAssignDevelopers(prisma, assignerCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(assertCanAssignDevelopers(prisma, assignedDevCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );

    // Sales Member Assignment & Sales Brief Verification Authority (ONLY assigned Sales Manager)
    await expect(
      assertCanAssignSalesMember(prisma, assignedSmCtx, project.id),
    ).resolves.toBeUndefined();
    await expect(assertCanAssignSalesMember(prisma, unassignedSmCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(assertCanAssignSalesMember(prisma, salesCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(
      assertCanVerifySalesBrief(prisma, assignedSmCtx, project.id),
    ).resolves.toBeUndefined();
    await expect(assertCanVerifySalesBrief(prisma, unassignedDevCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );

    // Project Read Scoping (SALES_MEMBER views all; DEVELOPER scoped strictly to assigned project)
    await expect(assertCanAccessProject(prisma, salesCtx, project.id)).resolves.toBeUndefined();
    await expect(assertCanAccessProject(prisma, assignedDevCtx, project.id)).resolves.toBeUndefined();
    await expect(assertCanAccessProject(prisma, unassignedDevCtx, project.id)).rejects.toThrow(
      ForbiddenError,
    );

    // Task & Deliverable Scoping
    await expect(assertCanAccessTask(prisma, assignedDevCtx, task.id)).resolves.toBeUndefined();
    await expect(assertCanAccessTask(prisma, unassignedDevCtx, task.id)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(
      assertCanAccessTask(prisma, assignedDevCtx, task.id, { forMutation: true }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      assertCanAccessTask(prisma, assignedPmCtx, task.id, { forMutation: true }),
    ).resolves.toBeUndefined();
    await expect(
      assertCanSubmitDeliverable(prisma, assignedDevCtx, task.id),
    ).resolves.toBeUndefined();
    await expect(
      assertCanSubmitDeliverable(prisma, unassignedDevCtx, task.id),
    ).rejects.toThrow(ForbiddenError);

    // Verify RBAC_ACCESS_DENIED audit log was recorded cleanly without secrets
    const denialLogs = await prisma.auditLog.findMany({
      where: {
        actorId: assigner.user.id,
        action: "RBAC_ACCESS_DENIED",
      },
    });
    expect(denialLogs.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(denialLogs)).not.toContain("passwordHash");
  }, 25_000);

  it("enforces DB-driven system:manage permission on session revocation without hardcoded ADMIN_CEO bypass", async () => {
    const dev = await seedActor([RoleCode.DEVELOPER]);
    const admin = await seedActor([RoleCode.ADMIN_CEO]);

    const devCtx = await resolveAuthorizationContext(prisma, dev.sessionUser);
    const adminCtx = await resolveAuthorizationContext(prisma, admin.sessionUser);

    // Simulated ADMIN_CEO context whose DB-resolved permission list omits `system:manage`
    const adminWithoutSystemManage = {
      ...adminCtx,
      permissions: adminCtx.permissions.filter((p) => p !== PERMISSION_CODES.SYSTEM_MANAGE),
    };

    await expect(
      assertCanRevokeSession(prisma, adminWithoutSystemManage, dev.user.id, dev.session.sessionId),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      requirePermission(adminWithoutSystemManage, PERMISSION_CODES.SYSTEM_MANAGE),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      revokeSessionById(prisma, {
        sessionId: dev.session.sessionId,
        actor: adminWithoutSystemManage,
      }),
    ).rejects.toThrow(ForbiddenError);

    // Confirm victim session was NOT modified in PostgreSQL
    const untouchedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: dev.session.sessionId },
    });
    expect(untouchedSession.revokedAt).toBeNull();

    // Real ADMIN_CEO holding system:manage succeeds
    await expect(
      revokeSessionById(prisma, {
        sessionId: dev.session.sessionId,
        actor: adminCtx,
      }),
    ).resolves.toMatchObject({ alreadyRevoked: false });

    // Non-admin self-revocation permitted by ownership
    const devSession2 = await createUserSession(prisma, { userId: dev.user.id });
    await expect(
      assertCanRevokeSession(prisma, devCtx, dev.user.id, devSession2.sessionId),
    ).resolves.toEqual({ isSelf: true });
  }, 15_000);
});
