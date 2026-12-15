import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { getQueryAssignedUserIds } from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveAssignableEmployees,
  findEligibleLaunchDeals,
  findProjectDetailById,
  isPrismaUniqueViolation,
  type DbClientLike,
} from "@/server/repositories";
import { assertCanLaunchProject } from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type {
  AssignableEmployeeOptionDto,
  LaunchQueueDealDto,
  ProjectDetailDto,
  ProjectLaunchMetadataDto,
} from "../types/project.types";
import { launchProjectSchema, type LaunchProjectInput } from "../validators/project.validators";
import { toProjectDetailDto } from "./project.mapper";

function generateProjectCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `PRJ-${year}-${suffix}`;
}

export function mapEmployeeCandidate(
  emp: Awaited<ReturnType<typeof findActiveAssignableEmployees>>[number],
): AssignableEmployeeOptionDto {
  return {
    employeeId: emp.id,
    userId: emp.userId,
    name: emp.user.name,
    email: emp.user.email,
    designation: emp.designation,
    departmentName: emp.department.name,
    roles: emp.user.userRoles.map((ur) => ur.role.code),
  };
}

/**
 * Loads Confirmed unconverted Deals and eligible Project Manager / Sales Manager candidates
 * for the Project Assigner launch workspace.
 */
export async function getProjectLaunchQueue(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<ProjectLaunchMetadataDto> {
  await assertCanLaunchProject(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });

  const [deals, employees, services] = await Promise.all([
    findEligibleLaunchDeals(db),
    findActiveAssignableEmployees(db),
    db.service.findMany({
      where: { isActive: true },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  const candidates = employees.map(mapEmployeeCandidate);

  const confirmedDeals: LaunchQueueDealDto[] = deals.map((d) => ({
    id: d.id,
    dealCode: d.dealCode,
    confirmedBudget: d.confirmedBudget.toString(),
    currency: d.currency,
    confirmedAt: d.confirmedAt.toISOString(),
    notes: d.notes,
    client: d.query.client,
    query: {
      id: d.query.id,
      queryCode: d.query.queryCode,
      subject: d.query.subject,
      requirements: d.query.requirements,
      leadSourceName: d.query.leadSource.name,
    },
    acceptedProposal: d.acceptedProposal,
    services: d.services.map((s) => ({
      id: s.id,
      serviceId: s.serviceId,
      serviceName: s.service.name,
      agreedScope: s.agreedScope,
      agreedAmount: s.agreedAmount.toString(),
    })),
  }));

  return {
    confirmedDeals,
    projectManagers: candidates.filter((c) => c.roles.includes("PROJECT_MANAGER")),
    salesManagers: candidates.filter((c) => c.roles.includes("SALES_MANAGER")),
    services,
  };
}

/**
 * Atomically converts a Confirmed Deal into an active launched Project,
 * assigns one Project Manager and one Sales Manager, initializes Scope Version v1,
 * transitions Deal -> LAUNCHED, writes notifications & security audit logs.
 */
export async function launchProjectFromDeal(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: LaunchProjectInput,
): Promise<ProjectDetailDto> {
  const input = parseOrThrow(launchProjectSchema, rawInput);
  await assertCanLaunchProject(db, ctx.actor, input.dealId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to launch a project.");
  }

  const [pmEmployee, smEmployee] = await Promise.all([
    db.employee.findUnique({
      where: { id: input.projectManagerEmployeeId },
      select: {
        id: true,
        userId: true,
        isActive: true,
        user: {
          select: {
            isActive: true,
            name: true,
            userRoles: { select: { role: { select: { code: true } } } },
          },
        },
      },
    }),
    db.employee.findUnique({
      where: { id: input.salesManagerEmployeeId },
      select: {
        id: true,
        userId: true,
        isActive: true,
        user: {
          select: {
            isActive: true,
            name: true,
            userRoles: { select: { role: { select: { code: true } } } },
          },
        },
      },
    }),
  ]);

  if (!pmEmployee || !pmEmployee.isActive || !pmEmployee.user.isActive) {
    throw new BadRequestError("Selected Project Manager is inactive or not found.");
  }
  if (!pmEmployee.user.userRoles.some((ur) => ur.role.code === "PROJECT_MANAGER")) {
    throw new BadRequestError("Selected Project Manager must hold the PROJECT_MANAGER role.");
  }

  if (!smEmployee || !smEmployee.isActive || !smEmployee.user.isActive) {
    throw new BadRequestError("Selected Sales Manager is inactive or not found.");
  }
  if (!smEmployee.user.userRoles.some((ur) => ur.role.code === "SALES_MANAGER")) {
    throw new BadRequestError("Selected Sales Manager must hold the SALES_MANAGER role.");
  }

  if (input.serviceIds && input.serviceIds.length > 0) {
    const validServices = await db.service.findMany({
      where: { id: { in: input.serviceIds }, isActive: true },
      select: { id: true },
    });
    if (validServices.length !== new Set(input.serviceIds).size) {
      throw new BadRequestError("One or more selected services are invalid or inactive.");
    }
  }

  const now = new Date();
  let createdProjectId: string | null = null;
  let queuedEmailIds: string[] = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    const projectCode = generateProjectCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        // Lock the deal row inside transaction to prevent concurrent duplicate launches.
        await tx.$queryRaw`SELECT "id" FROM "deals" WHERE "id" = ${input.dealId}::uuid FOR UPDATE`;

        const deal = await tx.deal.findUnique({
          where: { id: input.dealId },
          select: {
            id: true,
            dealCode: true,
            status: true,
            confirmedBudget: true,
            currency: true,
            queryId: true,
            query: {
              select: {
                clientId: true,
                queryCode: true,
              },
            },
            services: {
              select: {
                serviceId: true,
                agreedScope: true,
                service: { select: { name: true } },
              },
            },
            projects: {
              where: { status: { not: "CANCELLED" } },
              select: { id: true, projectCode: true },
            },
          },
        });

        if (!deal) {
          throw new NotFoundError("Confirmed deal not found.");
        }
        if (deal.status !== "CONFIRMED") {
          throw new ConflictError(
            `Deal ${deal.dealCode} cannot be launched because its status is ${deal.status}.`,
          );
        }
        if (deal.projects.length > 0) {
          throw new ConflictError(
            `Deal ${deal.dealCode} is already linked to active project ${deal.projects[0]!.projectCode}.`,
          );
        }

        const serviceIdsToAttach =
          input.serviceIds && input.serviceIds.length > 0
            ? Array.from(new Set(input.serviceIds))
            : deal.services.map((s) => s.serviceId);

        if (serviceIdsToAttach.length === 0) {
          throw new BadRequestError("At least one service must be linked to launch the project.");
        }

        const dealScopeByService = new Map(
          deal.services.map((s) => [s.serviceId, { scope: s.agreedScope, name: s.service.name }]),
        );

        const project = await tx.project.create({
          data: {
            projectCode,
            clientId: deal.query.clientId,
            dealId: deal.id,
            launchedById: ctx.actor.employeeId!,
            title: input.title,
            description: input.description,
            priority: input.priority,
            status: "LAUNCHED",
            budget: deal.confirmedBudget,
            currency: deal.currency,
            progressPercent: 0,
            launchDate: input.launchDate,
            deadline: input.deadline,
            services: {
              createMany: {
                data: serviceIdsToAttach.map((serviceId) => ({
                  serviceId,
                  scopeSummary: dealScopeByService.get(serviceId)?.scope ?? null,
                })),
              },
            },
          },
          select: { id: true, projectCode: true, title: true },
        });

        await tx.deal.update({
          where: { id: deal.id },
          data: { status: "LAUNCHED" },
        });

        await tx.projectAssignment.createMany({
          data: [
            {
              projectId: project.id,
              employeeId: pmEmployee.id,
              assignedById: ctx.actor.employeeId!,
              assignmentRole: "PROJECT_MANAGER",
              assignedAt: now,
              assignmentReason: input.assignmentReason ?? "Initial project launch manager assignment",
            },
            {
              projectId: project.id,
              employeeId: smEmployee.id,
              assignedById: ctx.actor.employeeId!,
              assignmentRole: "SALES_MANAGER",
              assignedAt: now,
              assignmentReason: input.assignmentReason ?? "Initial project launch sales coordination assignment",
            },
          ],
        });

        await tx.projectStatusHistory.create({
          data: {
            projectId: project.id,
            changedById: ctx.actor.employeeId!,
            oldStatus: "DRAFT",
            newStatus: "LAUNCHED",
            reason: `Launched from confirmed deal ${deal.dealCode}`,
            changedAt: now,
          },
        });

        // Baseline initial immutable Scope Version v1 from the confirmed deal
        await tx.projectScopeVersion.create({
          data: {
            projectId: project.id,
            versionNumber: 1,
            approvedById: ctx.actor.employeeId!,
            effectiveAt: now,
            items: {
              createMany: {
                data:
                  deal.services.length > 0
                    ? deal.services.map((s) => ({
                        itemTitle: s.service.name,
                        itemDescription: s.agreedScope,
                      }))
                    : [
                        {
                          itemTitle: input.title,
                          itemDescription: input.description,
                        },
                      ],
              },
            },
          },
        });

        await tx.projectActivity.createMany({
          data: [
            {
              projectId: project.id,
              actorId: ctx.actor.employeeId!,
              eventType: "PROJECT_LAUNCHED",
              entityType: "PROJECT",
              entityId: project.id,
              description: `Launched project ${project.projectCode} from confirmed deal ${deal.dealCode}.`,
              createdAt: now,
            },
            {
              projectId: project.id,
              actorId: ctx.actor.employeeId!,
              eventType: "PROJECT_ASSIGNED",
              entityType: "PROJECT_ASSIGNMENT",
              entityId: project.id,
              description: `Assigned ${pmEmployee.user.name} as Project Manager and ${smEmployee.user.name} as Sales Manager.`,
              createdAt: now,
            },
          ],
        });

        const queryAssigneeIds = await getQueryAssignedUserIds(tx, deal.queryId);
        const emitted = await emitNotificationEvents(tx, [
          {
            recipientUserIds: [pmEmployee.userId],
            actorUserId: ctx.actor.userId,
            projectId: project.id,
            eventType: "PROJECT_MANAGER_ASSIGNED",
            title: `Assigned as PM: ${project.projectCode}`,
            message: `You were assigned as Project Manager on ${project.projectCode} (${project.title}).`,
            entityType: "PROJECT",
            entityId: project.id,
            actionUrl: `/projects/${project.id}`,
            dedupeKey: `pm-${pmEmployee.id}`,
          },
          {
            recipientUserIds: [smEmployee.userId],
            actorUserId: ctx.actor.userId,
            projectId: project.id,
            eventType: "SALES_MANAGER_ASSIGNED",
            title: `Assigned as Sales Manager: ${project.projectCode}`,
            message: `You were assigned as Sales Manager on ${project.projectCode} (${project.title}).`,
            entityType: "PROJECT",
            entityId: project.id,
            actionUrl: `/projects/${project.id}`,
            dedupeKey: `sm-${smEmployee.id}`,
          },
          {
            recipientUserIds: queryAssigneeIds.filter(
              (id) => id !== pmEmployee.userId && id !== smEmployee.userId,
            ),
            actorUserId: ctx.actor.userId,
            projectId: project.id,
            eventType: "PROJECT_LAUNCHED",
            title: `Deal Launched to Project: ${project.projectCode}`,
            message: `Confirmed deal ${deal.dealCode} was launched as project ${project.projectCode} (${project.title}).`,
            entityType: "PROJECT",
            entityId: project.id,
            actionUrl: `/projects/${project.id}`,
            dedupeKey: `launch`,
          },
        ]);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "PROJECT",
          entityId: project.id,
          action: "PROJECT_LAUNCHED",
          ipAddress: ctx.ipAddress,
          newValues: {
            projectCode: project.projectCode,
            dealId: deal.id,
            dealCode: deal.dealCode,
            projectManagerEmployeeId: pmEmployee.id,
            salesManagerEmployeeId: smEmployee.id,
          },
        });

        return { id: project.id, emailDeliveryIds: emitted.emailDeliveryIds };
      });
      createdProjectId = txOut.id;
      queuedEmailIds = txOut.emailDeliveryIds;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const existingProject = await db.project.findFirst({
          where: { dealId: input.dealId, status: { not: "CANCELLED" } },
          select: { projectCode: true },
        });
        if (existingProject) {
          throw new ConflictError(
            `This deal has already been launched into project ${existingProject.projectCode}.`,
          );
        }
        if (attempt < 2) continue;
      }
      throw error;
    }
  }

  if (!createdProjectId) {
    throw new ConflictError("Unable to generate a unique project code. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const [detail, allEmployees] = await Promise.all([
    findProjectDetailById(db, createdProjectId),
    findActiveAssignableEmployees(db),
  ]);
  if (!detail) {
    throw new NotFoundError("Launched project could not be loaded.");
  }
  return toProjectDetailDto(detail, allEmployees);
}
