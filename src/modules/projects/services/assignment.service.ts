import "server-only";
import type { PrismaClient, ProjectAssignmentRole, RoleCode } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
  type NotificationDispatchEvent,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveAssignableEmployees,
  findProjectDetailById,
  isPrismaUniqueViolation,
} from "@/server/repositories";
import {
  assertCanAssignDevelopers,
  assertCanAssignManagers,
  assertCanAssignSalesMember,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import {
  PROJECT_ASSIGNMENT_ROLE_LABELS,
  type ProjectDetailDto,
} from "../types/project.types";
import {
  assignProjectMemberSchema,
  type AssignProjectMemberInput,
} from "../validators/project.validators";
import { toProjectDetailDto } from "./project.mapper";

const REQUIRED_ROLE_FOR_ASSIGNMENT: Record<ProjectAssignmentRole, RoleCode> = {
  PROJECT_MANAGER: "PROJECT_MANAGER",
  SALES_MANAGER: "SALES_MANAGER",
  PRIMARY_DEVELOPER: "DEVELOPER",
  SECONDARY_DEVELOPER: "DEVELOPER",
  ADDITIONAL_DEVELOPER: "DEVELOPER",
  SALES_MEMBER: "SALES_MEMBER",
};

const SINGLETON_ROLES = new Set<ProjectAssignmentRole>([
  "PROJECT_MANAGER",
  "SALES_MANAGER",
  "PRIMARY_DEVELOPER",
  "SECONDARY_DEVELOPER",
  "SALES_MEMBER",
]);

/**
 * Assigns an eligible active employee to a project role while enforcing approved authority boundaries:
 * - PROJECT_MANAGER / SALES_MANAGER -> Project Assigner or Admin (`projects:assign_managers`).
 * - PRIMARY_DEVELOPER / SECONDARY_DEVELOPER / ADDITIONAL_DEVELOPER -> Project Manager on this project (`projects:assign_developers`).
 * - SALES_MEMBER -> Sales Manager on this project (`projects:assign_sales_member`).
 * Preserves all prior assignment history by setting `endedAt` on superseded singleton assignments.
 */
export async function assignProjectMember(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: AssignProjectMemberInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(assignProjectMemberSchema, rawInput);

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to manage project assignments.");
  }

  if (input.assignmentRole === "PROJECT_MANAGER" || input.assignmentRole === "SALES_MANAGER") {
    await assertCanAssignManagers(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  } else if (input.assignmentRole === "SALES_MEMBER") {
    await assertCanAssignSalesMember(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  } else {
    await assertCanAssignDevelopers(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  }

  const targetEmployee = await db.employee.findUnique({
    where: { id: input.employeeId },
    select: {
      id: true,
      userId: true,
      isActive: true,
      user: {
        select: {
          id: true,
          name: true,
          isActive: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
      },
    },
  });

  if (!targetEmployee || !targetEmployee.isActive || !targetEmployee.user.isActive) {
    throw new BadRequestError("Target employee is inactive or does not exist.");
  }

  const requiredCanonicalRole = REQUIRED_ROLE_FOR_ASSIGNMENT[input.assignmentRole];
  const hasRequiredRole = targetEmployee.user.userRoles.some(
    (ur) => ur.role.code === requiredCanonicalRole,
  );
  if (!hasRequiredRole) {
    throw new BadRequestError(
      `Selected employee must hold the ${requiredCanonicalRole} role for ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]}.`,
    );
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  try {
    await runInTransaction(db, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: { id: true, projectCode: true, title: true, status: true },
      });
      if (!project) {
        throw new NotFoundError("Project not found.");
      }
      if (project.status === "CANCELLED" || project.status === "DELIVERED") {
        throw new ConflictError(
          `Cannot modify assignments on a project with status ${project.status}.`,
        );
      }

      // Prevent the same employee from holding conflicting active Primary/Secondary/Additional developer slots
      if (
        input.assignmentRole === "PRIMARY_DEVELOPER" ||
        input.assignmentRole === "SECONDARY_DEVELOPER" ||
        input.assignmentRole === "ADDITIONAL_DEVELOPER"
      ) {
        const existingDevSlot = await tx.projectAssignment.findFirst({
          where: {
            projectId,
            employeeId: targetEmployee.id,
            endedAt: null,
            assignmentRole: {
              in: ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"],
            },
          },
          select: { id: true, assignmentRole: true },
        });
        if (existingDevSlot) {
          if (existingDevSlot.assignmentRole === input.assignmentRole) {
            throw new ConflictError(
              `${targetEmployee.user.name} is already actively assigned as ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]}.`,
            );
          }
          // End previous developer role cleanly before moving them to the new developer role
          await tx.projectAssignment.update({
            where: { id: existingDevSlot.id },
            data: { endedAt: now },
          });
        }
      }

      let previousEmployeeId: string | null = null;
      let previousUserId: string | null = null;
      if (SINGLETON_ROLES.has(input.assignmentRole)) {
        const currentSingleton = await tx.projectAssignment.findFirst({
          where: {
            projectId,
            assignmentRole: input.assignmentRole,
            endedAt: null,
          },
          select: {
            id: true,
            employeeId: true,
            employee: { select: { userId: true } },
          },
        });
        if (currentSingleton) {
          if (currentSingleton.employeeId === targetEmployee.id) {
            throw new ConflictError(
              `${targetEmployee.user.name} is already the active ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]}.`,
            );
          }
          previousEmployeeId = currentSingleton.employeeId;
          previousUserId = currentSingleton.employee.userId;
          await tx.projectAssignment.update({
            where: { id: currentSingleton.id },
            data: { endedAt: now },
          });
        }
      }

      const created = await tx.projectAssignment.create({
        data: {
          projectId,
          employeeId: targetEmployee.id,
          assignedById: ctx.actor.employeeId!,
          assignmentRole: input.assignmentRole,
          assignedAt: now,
          assignmentReason: input.assignmentReason,
        },
        select: { id: true },
      });

      // Automatically advance project from LAUNCHED -> ASSIGNED once developers or sales members join
      if (project.status === "LAUNCHED") {
        await tx.project.update({
          where: { id: projectId },
          data: { status: "ASSIGNED" },
        });
        await tx.projectStatusHistory.create({
          data: {
            projectId,
            changedById: ctx.actor.employeeId!,
            oldStatus: "LAUNCHED",
            newStatus: "ASSIGNED",
            reason: `${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]} assigned`,
            changedAt: now,
          },
        });
      }

      await tx.projectActivity.create({
        data: {
          projectId,
          actorId: ctx.actor.employeeId!,
          eventType: "PROJECT_ASSIGNED",
          entityType: "PROJECT_ASSIGNMENT",
          entityId: created.id,
          description: `Assigned ${targetEmployee.user.name} as ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]}.`,
          createdAt: now,
        },
      });

      const notifyEvents: NotificationDispatchEvent[] = [
        {
          recipientUserIds: [targetEmployee.userId],
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: `${input.assignmentRole}_ASSIGNED`,
          title: `Assigned as ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]}: ${project.projectCode}`,
          message: `You have been assigned as ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]} on ${project.projectCode} (${project.title}).`,
          entityType: "PROJECT_ASSIGNMENT",
          entityId: created.id,
          actionUrl: `/projects/${projectId}`,
          dedupeKey: `assigned`,
        },
      ];

      if (previousUserId && previousUserId !== targetEmployee.userId) {
        notifyEvents.push({
          recipientUserIds: [previousUserId],
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: "PROJECT_ASSIGNMENT_ENDED",
          title: `Project Role Reassigned: ${project.projectCode}`,
          message: `Your ${PROJECT_ASSIGNMENT_ROLE_LABELS[input.assignmentRole]} assignment on ${project.projectCode} (${project.title}) has ended and been transitioned to ${targetEmployee.user.name}.`,
          entityType: "PROJECT_ASSIGNMENT",
          entityId: created.id,
          actionUrl: `/projects/${projectId}`,
          dedupeKey: `replaced`,
        });
      }

      const emitted = await emitNotificationEvents(tx, notifyEvents);
      queuedEmailIds = emitted.emailDeliveryIds;

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "PROJECT_ASSIGNMENT",
        entityId: created.id,
        action: "PROJECT_ASSIGNED",
        ipAddress: ctx.ipAddress,
        oldValues: previousEmployeeId ? { employeeId: previousEmployeeId } : undefined,
        newValues: {
          projectId,
          employeeId: targetEmployee.id,
          assignmentRole: input.assignmentRole,
        },
      });
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("This employee is already actively assigned to that role.");
    }
    throw error;
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const [detail, allEmployees] = await Promise.all([
    findProjectDetailById(db, projectId),
    findActiveAssignableEmployees(db),
  ]);
  if (!detail) {
    throw new NotFoundError("Project not found.");
  }
  return toProjectDetailDto(detail, allEmployees);
}

/**
 * Ends an active project assignment (`endedAt = now`) without deleting historical records.
 */
export async function endProjectAssignment(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawAssignmentId: string,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const assignmentId = parseOrThrow(idSchema, rawAssignmentId);

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required.");
  }

  const existing = await db.projectAssignment.findFirst({
    where: { id: assignmentId, projectId },
    select: {
      id: true,
      assignmentRole: true,
      endedAt: true,
      project: { select: { projectCode: true, title: true } },
      employee: { select: { userId: true, user: { select: { name: true } } } },
    },
  });
  if (!existing) {
    throw new NotFoundError("Project assignment record not found.");
  }

  if (existing.assignmentRole === "PROJECT_MANAGER" || existing.assignmentRole === "SALES_MANAGER") {
    await assertCanAssignManagers(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  } else if (existing.assignmentRole === "SALES_MEMBER") {
    await assertCanAssignSalesMember(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  } else {
    await assertCanAssignDevelopers(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  }

  if (existing.endedAt) {
    throw new ConflictError("This assignment has already ended.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.projectAssignment.update({
      where: { id: assignmentId },
      data: { endedAt: now },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "PROJECT_ASSIGNMENT_ENDED",
        entityType: "PROJECT_ASSIGNMENT",
        entityId: assignmentId,
        description: `Ended ${PROJECT_ASSIGNMENT_ROLE_LABELS[existing.assignmentRole]} assignment for ${existing.employee.user.name}.`,
        createdAt: now,
      },
    });

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [existing.employee.userId],
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "PROJECT_ASSIGNMENT_ENDED",
        title: `Project Assignment Ended: ${existing.project.projectCode}`,
        message: `Your ${PROJECT_ASSIGNMENT_ROLE_LABELS[existing.assignmentRole]} assignment on ${existing.project.projectCode} (${existing.project.title}) has been ended.`,
        entityType: "PROJECT_ASSIGNMENT",
        entityId: assignmentId,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `ended`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_ASSIGNMENT",
      entityId: assignmentId,
      action: "PROJECT_ASSIGNMENT_ENDED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        projectId,
        assignmentRole: existing.assignmentRole,
      },
      newValues: { endedAt: now.toISOString() },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const [detail, allEmployees] = await Promise.all([
    findProjectDetailById(db, projectId),
    findActiveAssignableEmployees(db),
  ]);
  if (!detail) {
    throw new NotFoundError("Project not found.");
  }
  return toProjectDetailDto(detail, allEmployees);
}
