import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
  type NotificationDispatchEvent,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getActiveUserIdsWithPermission,
  getProjectAssignedUserIds,
  getProjectIncludedDeveloperUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveAssignableEmployees,
  findPaginatedProjectActivities,
  findPaginatedProjectUpdates,
  findPaginatedProjects,
  findProjectDetailById,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import {
  assertCanAccessProject,
  assertCanCommentProjectUpdate,
  assertCanConfirmDelivery,
  assertCanManageProjectExecution,
  assertCanManageSalesBrief,
  assertCanPostProjectUpdate,
  assertCanRecordClientApproval,
  assertCanVerifySalesBrief,
  PERMISSION_CODES,
} from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type {
  ProjectActivityDto,
  ProjectDetailDto,
  ProjectSummaryDto,
  ProjectUpdateCommentDto,
  ProjectUpdateDto,
} from "../types/project.types";
import { isValidProjectStatusTransition } from "../validators/project-lifecycle";
import {
  confirmProjectDeliverySchema,
  createProjectUpdateCommentSchema,
  createProjectUpdateSchema,
  createSalesBriefSchema,
  projectListQuerySchema,
  projectUpdatesQuerySchema,
  recordClientApprovalSchema,
  updateProjectSchema,
  verifySalesBriefSchema,
  type ConfirmProjectDeliveryInput,
  type CreateProjectUpdateCommentInput,
  type CreateProjectUpdateInput,
  type CreateSalesBriefInput,
  type ProjectListQueryInput,
  type ProjectUpdatesQueryInput,
  type RecordClientApprovalInput,
  type UpdateProjectInput,
  type VerifySalesBriefInput,
} from "../validators/project.validators";
import { toProjectDetailDto, toProjectSummaryDto } from "./project.mapper";

/**
 * Lists projects respecting database RBAC (`projects:read_all` for agency scope,
 * or strictly assigned projects for Developers / `?scope=my`).
 */
export async function listProjects(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<ProjectListQueryInput> = {},
): Promise<PaginatedResult<ProjectSummaryDto>> {
  const query = parseOrThrow(projectListQuerySchema, rawQuery);
  const assignedOnly = query.scope === "my";

  if (!assignedOnly) {
    await enforceServicePermission(db, ctx, PERMISSION_CODES.PROJECTS_READ_ALL, {
      entityType: "PROJECT",
      operation: "list_all_projects",
    });
  }

  const result = await findPaginatedProjects(db, ctx.actor, {
    search: query.search,
    status: query.status,
    priority: query.priority,
    assignedOnly,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toProjectSummaryDto),
    pagination: result.pagination,
  };
}

/**
 * Fetches complete project execution workspace after verifying `assertCanAccessProject`.
 */
export async function getProjectDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawProjectId: string,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  await assertCanAccessProject(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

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
 * Updates core project details (title, description, deadline, priority, or intermediate statuses).
 * Enforces `assertCanManageProjectExecution` and blocks skipping Final Delivery Confirmation.
 */
export async function updateProjectDetails(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: UpdateProjectInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(updateProjectSchema, rawInput);
  await assertCanManageProjectExecution(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const existing = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      projectCode: true,
      title: true,
      description: true,
      priority: true,
      status: true,
      launchDate: true,
      deadline: true,
      highPriorityCases: {
        where: { status: "ACTIVE" },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!existing) {
    throw new NotFoundError("Project not found.");
  }
  if (existing.status === "CANCELLED" || existing.status === "DELIVERED") {
    throw new ConflictError(`Cannot modify a project with status ${existing.status}.`);
  }

  const isConvertingToHigh = Boolean(input.priority === "HIGH" && existing.priority !== "HIGH");
  if (isConvertingToHigh && (!input.reason || input.reason.trim().length < 5)) {
    throw new BadRequestError(
      "A reason (at least 5 characters) is required when converting a project to High Priority.",
    );
  }

  const hasActiveHighPriority = existing.highPriorityCases.length > 0;
  if (
    hasActiveHighPriority &&
    input.priority &&
    (input.priority === "LOW" || input.priority === "MEDIUM")
  ) {
    throw new ConflictError(
      "An active High Priority escalation exists. Use Resolve High Priority (Sales Member / Sales Manager / Admin-CEO) to resolve it with solver attribution and summary.",
    );
  }

  if (input.status === "DELIVERED") {
    throw new BadRequestError(
      "Final delivery confirmation must be performed through the dedicated Delivery Confirmation workflow.",
    );
  }
  if (input.status === "CANCELLED") {
    throw new BadRequestError("Project cancellation belongs to the controlled Cancellation workflow.");
  }
  if (input.status && input.status !== existing.status) {
    if (!isValidProjectStatusTransition(existing.status, input.status)) {
      throw new BadRequestError(
        `Invalid project status transition from ${existing.status} to ${input.status}.`,
      );
    }
  }
  if (input.deadline && input.deadline.getTime() < existing.launchDate.getTime()) {
    throw new BadRequestError("Project deadline cannot be earlier than the launch date.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    const effectiveTitle = input.title ?? existing.title;
    const priorityChanged = Boolean(input.priority && input.priority !== existing.priority);
    const statusChanged = Boolean(input.status && input.status !== existing.status);
    const deadlineChanged = Boolean(
      input.deadline &&
        input.deadline.toISOString().slice(0, 10) !== existing.deadline.toISOString().slice(0, 10),
    );

    await tx.project.update({
      where: { id: projectId },
      data: {
        ...(input.title ? { title: input.title } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.deadline ? { deadline: input.deadline } : {}),
      },
    });

    if (statusChanged && input.status) {
      await tx.projectStatusHistory.create({
        data: {
          projectId,
          changedById: ctx.actor.employeeId!,
          oldStatus: existing.status,
          newStatus: input.status,
          reason: input.reason ?? "Status updated by Project Manager",
          changedAt: now,
        },
      });
    }

    if (priorityChanged && input.priority) {
      await tx.projectPriorityHistory.create({
        data: {
          projectId,
          changedById: ctx.actor.employeeId!,
          oldPriority: existing.priority,
          newPriority: input.priority,
          reason: input.reason ?? null,
          changedAt: now,
        },
      });

      if (input.priority === "HIGH" && !hasActiveHighPriority) {
        await tx.projectHighPriorityCase.create({
          data: {
            projectId,
            escalatedById: ctx.actor.employeeId!,
            reason: input.reason!,
            previousPriority: existing.priority === "URGENT" ? "MEDIUM" : existing.priority,
            escalatedPriority: "HIGH",
            status: "ACTIVE",
            escalatedAt: now,
          },
        });
      }
    }

    if (deadlineChanged && input.deadline) {
      await tx.projectDeadlineHistory.create({
        data: {
          projectId,
          changedById: ctx.actor.employeeId!,
          oldDeadline: existing.deadline,
          newDeadline: input.deadline,
          reason: input.reason ?? "Deadline adjusted",
          changedAt: now,
        },
      });
    }

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: projectId,
        description: `Updated project settings${priorityChanged ? ` (priority: ${existing.priority} → ${input.priority})` : ""}${statusChanged ? ` (status → ${input.status})` : ""}.`,
        createdAt: now,
      },
    });

    if (priorityChanged || statusChanged || deadlineChanged) {
      const [assignedUserIds, adminUserIds] = await Promise.all([
        getProjectAssignedUserIds(tx, projectId),
        getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
      ]);
      const recipients = [...assignedUserIds, ...adminUserIds];
      const projectEvents: NotificationDispatchEvent[] = [];

      if (priorityChanged && input.priority) {
        projectEvents.push({
          recipientUserIds: recipients,
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: "PROJECT_PRIORITY_CHANGED",
          title: `Priority Updated (${existing.priority} → ${input.priority}): ${existing.projectCode}`,
          message: `${ctx.actor.name} changed project priority of ${existing.projectCode} (${effectiveTitle}) from ${existing.priority} to ${input.priority}.${input.reason ? ` Reason: ${input.reason}` : ""}`,
          entityType: "PROJECT",
          entityId: projectId,
          actionUrl: `/projects/${projectId}`,
          dedupeKey: `priority-${input.priority}-${now.getTime()}`,
        });
      }

      if (statusChanged || deadlineChanged) {
        const changes: string[] = [];
        if (statusChanged && input.status) {
          changes.push(`status: ${existing.status} → ${input.status}`);
        }
        if (deadlineChanged && input.deadline) {
          changes.push(`deadline: ${input.deadline.toISOString().slice(0, 10)}`);
        }
        projectEvents.push({
          recipientUserIds: recipients,
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: "PROJECT_UPDATED",
          title: `Project Updated: ${existing.projectCode}`,
          message: `${ctx.actor.name} updated ${existing.projectCode} (${effectiveTitle}) — ${changes.join(", ")}.`,
          entityType: "PROJECT",
          entityId: projectId,
          actionUrl: `/projects/${projectId}`,
          dedupeKey: `meta-${now.getTime()}`,
        });
      }

      const emitted = await emitNotificationEvents(tx, projectEvents);
      queuedEmailIds = emitted.emailDeliveryIds;
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      action: statusChanged ? "PROJECT_STATUS_CHANGED" : "PROJECT_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        status: existing.status,
        priority: existing.priority,
        deadline: existing.deadline.toISOString().slice(0, 10),
      },
      newValues: {
        status: input.status ?? existing.status,
        priority: input.priority ?? existing.priority,
        deadline: (input.deadline ?? existing.deadline).toISOString().slice(0, 10),
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return getProjectDetail(db, ctx, projectId);
}

/**
 * Creates a new versioned Initial Client Sales Brief (`versionNumber = max + 1`).
 * PostgreSQL trigger `trg_invalidate_stale_sales_brief` automatically clears any previous
 * verification so the Sales Manager must verify the exact new version again.
 */
export async function createSalesBriefVersion(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: CreateSalesBriefInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(createSalesBriefSchema, rawInput);
  await assertCanManageSalesBrief(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        projectCode: true,
        title: true,
        verifiedBriefVersion: true,
        salesBriefs: {
          orderBy: [{ versionNumber: "desc" }],
          take: 1,
          select: { versionNumber: true },
        },
        assignments: {
          where: { endedAt: null, assignmentRole: "SALES_MANAGER" },
          select: { employee: { select: { userId: true } } },
        },
      },
    });

    if (!project) {
      throw new NotFoundError("Project not found.");
    }

    const nextVersion = (project.salesBriefs[0]?.versionNumber ?? 0) + 1;
    const created = await tx.projectSalesBrief.create({
      data: {
        projectId,
        createdById: ctx.actor.employeeId!,
        versionNumber: nextVersion,
        clientRequirements: input.clientRequirements,
        agreedScope: input.agreedScope,
        expectedDeliverables: input.expectedDeliverables,
        agreedBudget: input.agreedBudget,
        clientCommitments: input.clientCommitments,
        previousDiscussions: input.previousDiscussions,
        importantDeadlines: input.importantDeadlines,
        referenceLinks: input.referenceLinks,
        importantNotes: input.importantNotes,
      },
      select: { id: true, versionNumber: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "SALES_BRIEF_CREATED",
        entityType: "PROJECT_SALES_BRIEF",
        entityId: created.id,
        description: `Created Initial Client Sales Brief v${created.versionNumber} (awaiting Sales Manager verification).`,
        createdAt: now,
      },
    });

    const briefEvents: NotificationDispatchEvent[] = [
      {
        recipientUserIds: project.assignments.map((sm) => sm.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "SALES_BRIEF_VERIFICATION_REQUESTED",
        title: `Verify Sales Brief v${created.versionNumber}: ${project.projectCode}`,
        message: `Sales Brief v${created.versionNumber} was submitted for ${project.projectCode} (${project.title}) and requires Sales Manager verification.`,
        entityType: "PROJECT_SALES_BRIEF",
        entityId: created.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `verify-v${created.versionNumber}`,
      },
    ];

    if (project.verifiedBriefVersion !== null) {
      const pmAndSmIds = await getProjectAssignedUserIds(tx, projectId, [
        "PROJECT_MANAGER",
        "SALES_MANAGER",
      ]);
      briefEvents.push({
        recipientUserIds: pmAndSmIds,
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "SALES_BRIEF_INVALIDATED",
        title: `Sales Brief v${project.verifiedBriefVersion} Verification Reset: ${project.projectCode}`,
        message: `A new Sales Brief v${created.versionNumber} was submitted for ${project.projectCode}, invalidating prior v${project.verifiedBriefVersion} verification until re-verified.`,
        entityType: "PROJECT_SALES_BRIEF",
        entityId: created.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `invalidated-v${created.versionNumber}`,
      });
    }

    const emitted = await emitNotificationEvents(tx, briefEvents);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_SALES_BRIEF",
      entityId: created.id,
      action: "SALES_BRIEF_CREATED",
      ipAddress: ctx.ipAddress,
      oldValues: project.verifiedBriefVersion
        ? { verifiedBriefVersion: project.verifiedBriefVersion }
        : undefined,
      newValues: {
        projectId,
        versionNumber: created.versionNumber,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return getProjectDetail(db, ctx, projectId);
}

/**
 * Verifies the exact specified version of a Project's Initial Client Sales Brief (`projects:verify_sales_brief`).
 */
export async function verifySalesBrief(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawBriefId: string,
  rawInput: VerifySalesBriefInput = {},
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const briefId = parseOrThrow(idSchema, rawBriefId);
  const input = parseOrThrow(verifySalesBriefSchema, rawInput);
  await assertCanVerifySalesBrief(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const brief = await tx.projectSalesBrief.findFirst({
      where: { id: briefId, projectId },
      select: { id: true, versionNumber: true },
    });
    if (!brief) {
      throw new NotFoundError("Sales Brief version not found for this project.");
    }

    const latestBrief = await tx.projectSalesBrief.findFirst({
      where: { projectId },
      orderBy: [{ versionNumber: "desc" }],
      select: { id: true, versionNumber: true },
    });
    if (latestBrief && latestBrief.id !== brief.id) {
      throw new ConflictError(
        `Only the latest Sales Brief version (v${latestBrief.versionNumber}) can be verified.`,
      );
    }

    const project = await tx.project.update({
      where: { id: projectId },
      data: {
        verifiedSalesBriefId: brief.id,
        verifiedBriefVersion: brief.versionNumber,
        salesBriefVerifiedById: ctx.actor.employeeId!,
        salesBriefVerifiedAt: now,
      },
      select: {
        id: true,
        projectCode: true,
        title: true,
        assignments: {
          where: { endedAt: null },
          select: { employee: { select: { userId: true } } },
        },
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "SALES_BRIEF_VERIFIED",
        entityType: "PROJECT_SALES_BRIEF",
        entityId: brief.id,
        description: `Verified Sales Brief v${brief.versionNumber}${input.notes ? ` (${input.notes})` : ""}.`,
        createdAt: now,
      },
    });

    await emitNotificationEvents(tx, [
      {
        recipientUserIds: project.assignments.map((a) => a.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "SALES_BRIEF_VERIFIED",
        title: `Sales Brief v${brief.versionNumber} Verified: ${project.projectCode}`,
        message: `Sales Brief v${brief.versionNumber} on ${project.projectCode} (${project.title}) has been verified by Sales Manager.`,
        entityType: "PROJECT_SALES_BRIEF",
        entityId: brief.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `verified-v${brief.versionNumber}`,
      },
    ]);

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_SALES_BRIEF",
      entityId: brief.id,
      action: "SALES_BRIEF_VERIFIED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId,
        verifiedBriefVersion: brief.versionNumber,
      },
    });
  });

  return getProjectDetail(db, ctx, projectId);
}

/**
 * Records internal Client Approval against a `ClientContact` belonging to the project's client.
 * Never automatically marks the Project as `DELIVERED` — Final Delivery Confirmation remains strictly separate.
 */
export async function recordClientApproval(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: RecordClientApprovalInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(recordClientApprovalSchema, rawInput);
  await assertCanRecordClientApproval(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        projectCode: true,
        title: true,
        clientId: true,
        status: true,
        assignments: {
          where: {
            endedAt: null,
            assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER"] },
          },
          select: { employee: { select: { userId: true } } },
        },
      },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }
    if (project.status === "CANCELLED" || project.status === "DELIVERED") {
      throw new ConflictError(`Cannot record client approval when project is ${project.status}.`);
    }

    const contact = await tx.clientContact.findFirst({
      where: { id: input.clientContactId, clientId: project.clientId },
      select: { id: true, name: true, email: true },
    });
    if (!contact) {
      throw new BadRequestError("Selected client contact does not belong to this project's client.");
    }

    const nextStatus =
      input.approvalStatus === "APPROVED" ? "CLIENT_REVIEW" : "REVISION_REQUIRED";

    await tx.project.update({
      where: { id: projectId },
      data: {
        clientApprovedAt: input.approvalStatus === "APPROVED" ? now : null,
        clientApprovedById: contact.id,
        clientApprovalStatus: input.approvalStatus,
        clientApprovalReference: input.approvalReference,
        clientApprovalNotes: input.approvalNotes,
        status: nextStatus,
      },
    });

    if (project.status !== nextStatus) {
      await tx.projectStatusHistory.create({
        data: {
          projectId,
          changedById: ctx.actor.employeeId!,
          oldStatus: project.status,
          newStatus: nextStatus,
          reason: `Client approval recorded (${input.approvalStatus}) via ${contact.name}`,
          changedAt: now,
        },
      });
    }

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "CLIENT_APPROVAL_RECORDED",
        entityType: "PROJECT",
        entityId: projectId,
        description: `Recorded client feedback (${input.approvalStatus}) from contact ${contact.name}${input.approvalReference ? ` [${input.approvalReference}]` : ""}.`,
        createdAt: now,
      },
    });

    const emittedApproval = await emitNotificationEvents(tx, [
      {
        recipientUserIds: project.assignments.map((m) => m.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "CLIENT_APPROVAL_RECORDED",
        title: `Client ${input.approvalStatus === "APPROVED" ? "Approval" : "Revision"} Recorded: ${project.projectCode}`,
        message: `${contact.name} response (${input.approvalStatus}) was recorded on ${project.projectCode}. Final delivery confirmation remains separate.`,
        entityType: "PROJECT",
        entityId: projectId,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `client-approval-${now.getTime()}`,
      },
    ]);
    queuedEmailIds = emittedApproval.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      action: "CLIENT_APPROVAL_RECORDED",
      ipAddress: ctx.ipAddress,
      newValues: {
        clientContactId: contact.id,
        approvalStatus: input.approvalStatus,
        approvalReference: input.approvalReference,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return getProjectDetail(db, ctx, projectId);
}

/**
 * Confirms final project delivery (`projects:confirm_delivery`).
 * Requires internal Client Approval (`APPROVED`) to have already been recorded first.
 */
export async function confirmProjectDelivery(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: ConfirmProjectDeliveryInput = {},
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(confirmProjectDeliverySchema, rawInput);
  await assertCanConfirmDelivery(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        projectCode: true,
        title: true,
        status: true,
        clientApprovalStatus: true,
        clientApprovedAt: true,
        deliveryConfirmedAt: true,
        assignments: {
          where: { endedAt: null },
          select: { employee: { select: { userId: true } } },
        },
      },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }
    if (project.status === "CANCELLED") {
      throw new ConflictError("Cancelled projects cannot be marked as delivered.");
    }
    if (project.status === "DELIVERED" || project.deliveryConfirmedAt) {
      throw new ConflictError("Final delivery has already been confirmed for this project.");
    }
    if (project.clientApprovalStatus !== "APPROVED" || !project.clientApprovedAt) {
      throw new ConflictError(
        "Client approval (APPROVED) must be recorded internally before final delivery confirmation.",
      );
    }

    await tx.project.update({
      where: { id: projectId },
      data: {
        deliveryConfirmedAt: now,
        deliveryConfirmedById: ctx.actor.employeeId!,
        deliveredAt: now,
        deliveryConfirmationNotes: input.deliveryNotes,
        status: "DELIVERED",
      },
    });

    await tx.projectStatusHistory.create({
      data: {
        projectId,
        changedById: ctx.actor.employeeId!,
        oldStatus: project.status,
        newStatus: "DELIVERED",
        reason: input.deliveryNotes ?? "Final delivery confirmed by authorized manager",
        changedAt: now,
      },
    });

    await tx.deliverable.updateMany({
      where: { projectId, status: "APPROVED", clientConfirmedAt: null },
      data: { clientConfirmedAt: now },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "PROJECT_DELIVERY_CONFIRMED",
        entityType: "PROJECT",
        entityId: projectId,
        description: `Confirmed final delivery of ${project.projectCode}${input.deliveryNotes ? `: ${input.deliveryNotes}` : "."}`,
        createdAt: now,
      },
    });

    const emittedDelivery = await emitNotificationEvents(tx, [
      {
        recipientUserIds: project.assignments.map((a) => a.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "FINAL_DELIVERY_CONFIRMED",
        title: `Project Delivered: ${project.projectCode}`,
        message: `Final delivery for ${project.projectCode} (${project.title}) has been officially confirmed.`,
        entityType: "PROJECT",
        entityId: projectId,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `delivered`,
      },
    ]);
    queuedEmailIds = emittedDelivery.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      action: "PROJECT_DELIVERY_CONFIRMED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: project.status },
      newValues: {
        status: "DELIVERED",
        deliveryConfirmedAt: now.toISOString(),
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return getProjectDetail(db, ctx, projectId);
}

/**
 * Lists unified chronological ProjectActivity records across projects the actor can access.
 */
export async function listProjectTimeline(
  db: DbClientLike,
  ctx: ServiceContext,
  filters: { projectId?: string; eventType?: string; page?: number; pageSize?: number } = {},
): Promise<PaginatedResult<ProjectActivityDto>> {
  if (filters.projectId) {
    await assertCanAccessProject(db, ctx.actor, parseOrThrow(idSchema, filters.projectId), {
      ipAddress: ctx.ipAddress,
    });
  }

  const result = await findPaginatedProjectActivities(db, ctx.actor, filters);
  return {
    items: result.items.map((a) => ({
      id: a.id,
      projectId: a.projectId,
      projectCode: a.project.projectCode,
      projectTitle: a.project.title,
      eventType: a.eventType,
      entityType: a.entityType,
      entityId: a.entityId,
      description: a.description,
      createdAt: a.createdAt.toISOString(),
      actorName: a.actor.user.name,
      actorDesignation: a.actor.designation,
    })),
    pagination: result.pagination,
  };
}

/**
 * Lists Developer or Sales Project Updates across projects accessible to the actor.
 */
export async function listProjectUpdates(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<ProjectUpdatesQueryInput> = {},
): Promise<PaginatedResult<ProjectUpdateDto>> {
  const query = parseOrThrow(projectUpdatesQuerySchema, rawQuery);
  if (query.projectId) {
    await assertCanAccessProject(db, ctx.actor, query.projectId, { ipAddress: ctx.ipAddress });
  }

  const result = await findPaginatedProjectUpdates(db, ctx.actor, {
    projectId: query.projectId,
    updateType: query.updateType,
    hasBlocker: query.hasBlocker === "true" ? true : query.hasBlocker === "false" ? false : undefined,
    search: query.search,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map((u) => ({
      id: u.id,
      projectId: u.projectId,
      projectCode: u.project.projectCode,
      projectTitle: u.project.title,
      taskId: u.taskId,
      taskCode: u.task?.taskCode ?? null,
      taskTitle: u.task?.title ?? null,
      updateType: u.updateType,
      visibility: u.visibility,
      title: u.title,
      content: u.content,
      updateStatus: u.updateStatus,
      hasBlocker: u.hasBlocker,
      nextFollowUpAt: u.nextFollowUpAt ? u.nextFollowUpAt.toISOString().slice(0, 10) : null,
      structuredData:
        u.structuredData && typeof u.structuredData === "object"
          ? (u.structuredData as Record<string, unknown>)
          : null,
      createdAt: u.createdAt.toISOString(),
      authorId: u.author.id,
      authorName: u.author.user.name,
      authorDesignation: u.author.designation,
      comments: u.comments.map((c) => ({
        id: c.id,
        updateId: c.updateId,
        authorId: c.author.id,
        authorName: c.author.user.name,
        authorDesignation: c.author.designation,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
      })),
    })),
    pagination: result.pagination,
  };
}

/**
 * Posts a structured Developer or Sales Project Update tied to the authenticated employee.
 */
export async function createProjectUpdate(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: CreateProjectUpdateInput,
): Promise<ProjectUpdateDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(createProjectUpdateSchema, rawInput);
  await assertCanPostProjectUpdate(db, ctx.actor, projectId, input.updateType, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  if (input.taskId) {
    const task = await db.task.findFirst({
      where: { id: input.taskId, projectId },
      select: { id: true },
    });
    if (!task) {
      throw new BadRequestError("Linked task does not belong to this project.");
    }
  }

  const structuredData: Prisma.InputJsonValue | undefined =
    input.workCompleted || input.remainingWork || input.blockerDetails || input.referenceUrl
      ? {
          ...(input.workCompleted ? { workCompleted: input.workCompleted } : {}),
          ...(input.remainingWork ? { remainingWork: input.remainingWork } : {}),
          ...(input.blockerDetails ? { blockerDetails: input.blockerDetails } : {}),
          ...(input.referenceUrl ? { referenceUrl: input.referenceUrl } : {}),
        }
      : undefined;

  const now = new Date();
  let blockerEmailIds: string[] = [];
  const created = await runInTransaction(db, async (tx) => {
    const update = await tx.projectUpdate.create({
      data: {
        projectId,
        taskId: input.taskId ?? null,
        authorId: ctx.actor.employeeId!,
        updateType: input.updateType,
        visibility: input.visibility,
        title: input.title,
        content: input.content,
        updateStatus: input.updateStatus,
        hasBlocker: input.hasBlocker,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
        ...(structuredData ? { structuredData } : {}),
      },
      select: {
        id: true,
        projectId: true,
        taskId: true,
        updateType: true,
        visibility: true,
        title: true,
        content: true,
        updateStatus: true,
        hasBlocker: true,
        nextFollowUpAt: true,
        structuredData: true,
        createdAt: true,
        project: { select: { projectCode: true, title: true } },
        task: { select: { taskCode: true, title: true } },
        author: {
          select: {
            id: true,
            designation: true,
            user: { select: { name: true } },
          },
        },
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: input.updateType,
        entityType: "PROJECT_UPDATE",
        entityId: update.id,
        description: `${input.updateType === "DEVELOPER_UPDATE" ? "Developer update" : "Sales update"}: ${input.title}${input.hasBlocker ? " [Blocker flagged]" : ""}`,
        createdAt: now,
      },
    });

    const [assignedUserIds, adminUserIds] = await Promise.all([
      getProjectAssignedUserIds(tx, projectId),
      getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
    ]);
    const recipients = [...assignedUserIds, ...adminUserIds];

    if (input.hasBlocker) {
      const emitted = await emitNotificationEvents(tx, [
        {
          recipientUserIds: recipients,
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: "PROJECT_BLOCKER_REPORTED",
          title: `Blocker Flagged on ${update.project.projectCode}: ${input.title}`,
          message: `${ctx.actor.name} flagged a blocker update on ${update.project.projectCode}. Review the project Updates & Timeline tab for full details.`,
          emailSummary: `${ctx.actor.name} flagged a blocker on ${update.project.projectCode} (${update.project.title}). Sign in to review the project timeline.`,
          entityType: "PROJECT_UPDATE",
          entityId: update.id,
          actionUrl: `/projects/${projectId}`,
          dedupeKey: `blocker`,
        },
      ]);
      blockerEmailIds = emitted.emailDeliveryIds;
    } else {
      const isDev = input.updateType === "DEVELOPER_UPDATE";
      const emitted = await emitNotificationEvents(tx, [
        {
          recipientUserIds: recipients,
          actorUserId: ctx.actor.userId,
          projectId,
          eventType: isDev ? "DEVELOPER_UPDATE_POSTED" : "SALES_UPDATE_POSTED",
          title: `${isDev ? "Developer" : "Sales"} Update on ${update.project.projectCode}: ${input.title}`,
          message: `${ctx.actor.name} posted a ${isDev ? "technical progress" : "sales"} update on ${update.project.projectCode} (${update.project.title}).`,
          entityType: "PROJECT_UPDATE",
          entityId: update.id,
          actionUrl: isDev ? `/communications/developer-updates` : `/projects/${projectId}`,
          dedupeKey: `posted`,
        },
      ]);
      blockerEmailIds = emitted.emailDeliveryIds;
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_UPDATE",
      entityId: update.id,
      action: "PROJECT_UPDATE_POSTED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId,
        taskId: input.taskId ?? null,
        updateType: input.updateType,
        hasBlocker: input.hasBlocker,
      },
    });

    return update;
  });

  await dispatchQueuedEmailsSafely(db, blockerEmailIds);

  return {
    id: created.id,
    projectId: created.projectId,
    projectCode: created.project.projectCode,
    projectTitle: created.project.title,
    taskId: created.taskId,
    taskCode: created.task?.taskCode ?? null,
    taskTitle: created.task?.title ?? null,
    updateType: created.updateType,
    visibility: created.visibility,
    title: created.title,
    content: created.content,
    updateStatus: created.updateStatus,
    hasBlocker: created.hasBlocker,
    nextFollowUpAt: created.nextFollowUpAt
      ? created.nextFollowUpAt.toISOString().slice(0, 10)
      : null,
    structuredData:
      created.structuredData && typeof created.structuredData === "object"
        ? (created.structuredData as Record<string, unknown>)
        : null,
    createdAt: created.createdAt.toISOString(),
    authorId: created.author.id,
    authorName: created.author.user.name,
    authorDesignation: created.author.designation,
    comments: [],
  };
}

/**
 * Posts a reply comment on a ProjectUpdate (e.g. Project Manager reviewing a Developer technical update)
 * and notifies all Developers included on the project as well as the update author and Project Manager.
 */
export async function addProjectUpdateComment(
  db: PrismaClient,
  ctx: ServiceContext,
  rawUpdateId: string,
  rawInput: CreateProjectUpdateCommentInput,
): Promise<ProjectUpdateCommentDto> {
  const updateId = parseOrThrow(idSchema, rawUpdateId);
  const input = parseOrThrow(createProjectUpdateCommentSchema, rawInput);

  const targetUpdate = await db.projectUpdate.findUnique({
    where: { id: updateId },
    select: {
      id: true,
      projectId: true,
      title: true,
      updateType: true,
      project: { select: { projectCode: true, title: true } },
      author: { select: { id: true, userId: true } },
    },
  });
  if (!targetUpdate) {
    throw new NotFoundError("Project update not found.");
  }

  await assertCanCommentProjectUpdate(db, ctx.actor, targetUpdate.projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  const created = await runInTransaction(db, async (tx) => {
    const comment = await tx.projectUpdateComment.create({
      data: {
        updateId,
        authorId: ctx.actor.employeeId!,
        content: input.content,
      },
      select: {
        id: true,
        updateId: true,
        content: true,
        createdAt: true,
        author: {
          select: {
            id: true,
            designation: true,
            user: { select: { name: true } },
          },
        },
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId: targetUpdate.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "PROJECT_UPDATE_COMMENTED",
        entityType: "PROJECT_UPDATE",
        entityId: updateId,
        description: `Commented on update "${targetUpdate.title}".`,
        createdAt: now,
      },
    });

    const [includedDevIds, pmUserIds] = await Promise.all([
      getProjectIncludedDeveloperUserIds(tx, targetUpdate.projectId),
      getProjectAssignedUserIds(tx, targetUpdate.projectId, ["PROJECT_MANAGER"]),
    ]);

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [
          ...includedDevIds,
          ...pmUserIds,
          targetUpdate.author.userId,
        ],
        actorUserId: ctx.actor.userId,
        projectId: targetUpdate.projectId,
        eventType: "PROJECT_UPDATE_COMMENTED",
        title: `New Comment on Update (${targetUpdate.project.projectCode}): ${targetUpdate.title}`,
        message: `${ctx.actor.name} commented on "${targetUpdate.title}": ${input.content.slice(0, 140)}`,
        emailSummary: `${ctx.actor.name} commented on "${targetUpdate.title}" in ${targetUpdate.project.projectCode} (${targetUpdate.project.title}). Sign in to read the reply.`,
        entityType: "PROJECT_UPDATE",
        entityId: updateId,
        actionUrl:
          targetUpdate.updateType === "DEVELOPER_UPDATE"
            ? `/communications/developer-updates`
            : `/projects/${targetUpdate.projectId}`,
        dedupeKey: `comment-${comment.id}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_UPDATE",
      entityId: updateId,
      action: "PROJECT_UPDATE_COMMENT_CREATED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId: targetUpdate.projectId,
        commentId: comment.id,
      },
    });

    return comment;
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return {
    id: created.id,
    updateId: created.updateId,
    authorId: created.author.id,
    authorName: created.author.user.name,
    authorDesignation: created.author.designation,
    content: created.content,
    createdAt: created.createdAt.toISOString(),
  };
}
