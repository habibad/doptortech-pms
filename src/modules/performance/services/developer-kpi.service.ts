import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveDeveloperEmployees,
  findActiveDeveloperFormula,
  findKpiFormulaVersions,
  findKpiResultById,
  findKpiResults,
  findReportingPeriods,
  isPrismaUniqueViolation,
  type DbClientLike,
  type KpiResultRecord,
} from "@/server/repositories";
import {
  assertCanManageKpis,
  assertCanReadEmployeeKpi,
  hasAnyPermission,
  PERMISSION_CODES,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type {
  DeveloperKpiDashboardDto,
  DeveloperKpiSnapshotDto,
  KpiFormulaVersionDto,
  ReportingPeriodDto,
} from "../types/kpi.types";
import {
  calculateDeveloperKpiSchema,
  createReportingPeriodSchema,
  kpiQuerySchema,
  publishKpiSnapshotSchema,
  type CalculateDeveloperKpiInput,
  type CreateReportingPeriodInput,
  type KpiQueryInput,
  type PublishKpiSnapshotInput,
} from "../validators/kpi.validators";
import {
  computeDeveloperKpiMetrics,
  type DeveloperCancellationEvidence,
  type DeveloperDeliverableEvidence,
  type DeveloperTaskEvidence,
} from "./developer-kpi-calculator";

function toSnapshotDto(r: KpiResultRecord): DeveloperKpiSnapshotDto {
  return {
    id: r.id,
    employeeId: r.employeeId,
    employeeName: r.employee.user.name,
    employeeEmail: r.employee.user.email,
    designation: r.employee.designation,
    departmentName: r.employee.department.name,
    roleCode: r.role.code,
    roleName: r.role.name,
    periodId: r.periodId,
    periodName: r.period.periodName,
    periodStartDate: r.period.startDate.toISOString().slice(0, 10),
    periodEndDate: r.period.endDate.toISOString().slice(0, 10),
    periodStatus: r.period.status,
    formulaVersionId: r.formulaVersionId,
    formulaVersionName: r.formulaVersion.versionName,
    formulaVersionNumber: r.formulaVersion.versionNumber,
    formulaStatus: r.formulaVersion.status,
    calculationVersion: r.calculationVersion,
    isLatest: r.isLatest,
    finalScore: r.finalScore ? r.finalScore.toString() : null,
    resultStatus: r.resultStatus,
    notes: r.notes,
    calculationEvidence:
      r.calculationEvidence && typeof r.calculationEvidence === "object"
        ? (r.calculationEvidence as Record<string, unknown>)
        : null,
    calculatedAt: r.calculatedAt.toISOString(),
    calculatedByName: r.calculatedBy?.user.name ?? null,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    publishedByName: r.publishedBy?.user.name ?? null,
    metrics: r.metricResults.map((m) => ({
      id: m.id,
      metricCode: m.metricDefinition.metricCode,
      metricName: m.metricDefinition.metricName,
      calculationDescription: m.metricDefinition.calculationDescription,
      rawValue: m.rawValue ? m.rawValue.toString() : null,
      normalizedScore: m.normalizedScore.toString(),
      weightSnapshot: m.weightSnapshot ? m.weightSnapshot.toString() : null,
      weightedScore: m.weightedScore ? m.weightedScore.toString() : null,
      evidenceSummary:
        m.evidenceSummary && typeof m.evidenceSummary === "object"
          ? (m.evidenceSummary as Record<string, unknown>)
          : null,
    })),
  };
}

function toPeriodDto(p: {
  id: string;
  periodName: string;
  startDate: Date;
  endDate: Date;
  periodType: ReportingPeriodDto["periodType"];
  status: ReportingPeriodDto["status"];
}): ReportingPeriodDto {
  return {
    id: p.id,
    periodName: p.periodName,
    startDate: p.startDate.toISOString().slice(0, 10),
    endDate: p.endDate.toISOString().slice(0, 10),
    periodType: p.periodType,
    status: p.status,
  };
}

async function ensureDefaultReportingPeriod(db: PrismaClient): Promise<void> {
  const existing = await db.reportingPeriod.count();
  if (existing > 0) return;

  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const start = new Date(Date.UTC(y, m, 1));
  const end = new Date(Date.UTC(y, m + 1, 0));
  const monthStr = String(m + 1).padStart(2, "0");

  try {
    await db.reportingPeriod.create({
      data: {
        periodName: `${y}-${monthStr} Monthly`,
        startDate: start,
        endDate: end,
        periodType: "MONTHLY",
        status: "OPEN",
      },
    });
  } catch (error) {
    if (!isPrismaUniqueViolation(error)) {
      throw error;
    }
  }
}

export async function listKpiFormulas(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<KpiFormulaVersionDto[]> {
  await assertCanReadEmployeeKpi(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });
  const formulas = await findKpiFormulaVersions(db);

  return formulas.map((f) => ({
    id: f.id,
    versionName: f.versionName,
    versionNumber: f.versionNumber,
    status: f.status,
    effectiveFrom: f.effectiveFrom.toISOString().slice(0, 10),
    effectiveUntil: f.effectiveUntil ? f.effectiveUntil.toISOString().slice(0, 10) : null,
    metrics: f.metricDefinitions.map((m) => ({
      id: m.id,
      roleId: m.roleId,
      roleCode: m.role.code,
      roleName: m.role.name,
      metricCode: m.metricCode,
      metricName: m.metricName,
      weight: m.weight ? m.weight.toString() : null,
      calculationDescription: m.calculationDescription,
      isActive: m.isActive,
    })),
  }));
}

export async function getKpiDashboard(
  db: PrismaClient,
  ctx: ServiceContext,
  rawQuery: Partial<KpiQueryInput> = {},
): Promise<DeveloperKpiDashboardDto> {
  const query = parseOrThrow(kpiQuerySchema, rawQuery);
  const { agencyWideRead } = await assertCanReadEmployeeKpi(db, ctx.actor, query.employeeId, {
    ipAddress: ctx.ipAddress,
  });

  await ensureDefaultReportingPeriod(db);

  const effectiveEmployeeId = agencyWideRead ? query.employeeId : ctx.actor.employeeId!;
  const latestOnly = query.includeHistory !== "true";

  const [periods, developers, formulas, snapshots] = await Promise.all([
    findReportingPeriods(db),
    findActiveDeveloperEmployees(db),
    listKpiFormulas(db, ctx),
    findKpiResults(db, {
      employeeId: effectiveEmployeeId,
      periodId: query.periodId,
      latestOnly,
    }),
  ]);

  const scopedDevelopers = agencyWideRead
    ? developers
    : developers.filter((d) => d.id === ctx.actor.employeeId);

  const canManageKpis = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.REPORTS_PUBLISH,
  ]);

  return {
    periods: periods.map(toPeriodDto),
    developers: scopedDevelopers.map((d) => ({
      id: d.id,
      name: d.user.name,
      email: d.user.email,
      designation: d.designation,
      departmentName: d.department.name,
    })),
    formulas,
    snapshots: snapshots.map(toSnapshotDto),
    canManageKpis,
  };
}

export async function getEmployeeKpiDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
) {
  const employeeId = parseOrThrow(idSchema, rawEmployeeId);
  await assertCanReadEmployeeKpi(db, ctx.actor, employeeId, { ipAddress: ctx.ipAddress });

  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      designation: true,
      department: { select: { name: true } },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          isActive: true,
          userRoles: { select: { role: { select: { code: true, name: true } } } },
        },
      },
    },
  });
  if (!employee) {
    throw new NotFoundError("Employee not found.");
  }

  const [snapshots, projectAssignments, approvedAllocations] = await Promise.all([
    findKpiResults(db, { employeeId, latestOnly: false }),
    db.projectAssignment.findMany({
      where: { employeeId },
      orderBy: [{ assignedAt: "desc" }],
      take: 25,
      select: {
        id: true,
        assignmentRole: true,
        assignedAt: true,
        endedAt: true,
        project: {
          select: { id: true, projectCode: true, title: true, status: true },
        },
      },
    }),
    db.responsibilityAllocation.findMany({
      where: {
        employeeId,
        status: "APPROVED",
        cancellation: { approvalStatus: "APPROVED" },
      },
      orderBy: [{ reviewedAt: "desc" }],
      select: {
        id: true,
        responsibilityShare: true,
        justification: true,
        reviewedAt: true,
        cancellation: {
          select: {
            id: true,
            cancellationCode: true,
            project: { select: { id: true, projectCode: true, title: true } },
          },
        },
      },
    }),
  ]);

  const canManageKpis = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.REPORTS_PUBLISH,
  ]);

  return {
    employee: {
      id: employee.id,
      name: employee.user.name,
      email: employee.user.email,
      designation: employee.designation,
      departmentName: employee.department.name,
      roles: employee.user.userRoles.map((ur) => ur.role),
    },
    snapshots: snapshots.map(toSnapshotDto),
    projectAssignments: projectAssignments.map((pa) => ({
      id: pa.id,
      projectId: pa.project.id,
      projectCode: pa.project.projectCode,
      projectTitle: pa.project.title,
      projectStatus: pa.project.status,
      assignmentRole: pa.assignmentRole,
      assignedAt: pa.assignedAt.toISOString(),
      endedAt: pa.endedAt ? pa.endedAt.toISOString() : null,
    })),
    approvedCancellationAttributions: approvedAllocations.map((a) => ({
      id: a.id,
      cancellationId: a.cancellation.id,
      cancellationCode: a.cancellation.cancellationCode,
      projectId: a.cancellation.project.id,
      projectCode: a.cancellation.project.projectCode,
      projectTitle: a.cancellation.project.title,
      responsibilityShare: a.responsibilityShare.toString(),
      justification: a.justification,
      reviewedAt: a.reviewedAt ? a.reviewedAt.toISOString() : null,
    })),
    canManageKpis,
  };
}

export async function createReportingPeriod(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateReportingPeriodInput,
): Promise<ReportingPeriodDto> {
  await assertCanManageKpis(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });
  const input = parseOrThrow(createReportingPeriodSchema, rawInput);

  try {
    const created = await db.reportingPeriod.create({
      data: {
        periodName: input.periodName,
        startDate: input.startDate,
        endDate: input.endDate,
        periodType: input.periodType,
        status: "OPEN",
      },
    });
    return toPeriodDto(created);
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError(`Reporting period "${input.periodName}" already exists.`);
    }
    throw error;
  }
}

/**
 * Computes and stores an auditable Developer KPI snapshot for a given `(employeeId, periodId)`
 * using the active `DEVELOPER` `KpiFormulaVersion`.
 * - Refuses to calculate if target employee does not hold `DEVELOPER` (PM/SM/Sales formulas remain NOT_CONFIGURED).
 * - Never overwrites an already `PUBLISHED` snapshot.
 * - Prevents accidental duplicate calculations unless `recalculate: true`.
 */
export async function calculateDeveloperKpi(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CalculateDeveloperKpiInput,
): Promise<DeveloperKpiSnapshotDto> {
  const input = parseOrThrow(calculateDeveloperKpiSchema, rawInput);
  await assertCanManageKpis(db, ctx.actor, input.employeeId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const [employee, period, formula] = await Promise.all([
    db.employee.findUnique({
      where: { id: input.employeeId },
      select: {
        id: true,
        isActive: true,
        user: {
          select: {
            id: true,
            name: true,
            isActive: true,
            userRoles: { select: { role: { select: { id: true, code: true } } } },
          },
        },
      },
    }),
    db.reportingPeriod.findUnique({ where: { id: input.periodId } }),
    findActiveDeveloperFormula(db),
  ]);

  if (!employee || !employee.isActive || !employee.user.isActive) {
    throw new NotFoundError("Target developer employee was not found or is inactive.");
  }
  const developerRoleLink = employee.user.userRoles.find((r) => r.role.code === "DEVELOPER");
  if (!developerRoleLink) {
    throw new ConflictError(
      "KPI calculation is only active for employees with the DEVELOPER role. Project Manager and Sales KPI formulas remain unconfigured.",
    );
  }
  if (!period) {
    throw new NotFoundError("Reporting period not found.");
  }
  if (!formula || formula.status !== "ACTIVE" || formula.metricDefinitions.length === 0) {
    throw new ConflictError("No active approved Developer KPI formula version is configured.");
  }

  const formulaWeightSumBp = formula.metricDefinitions.reduce(
    (s, m) => s + Math.round(Number(m.weight?.toString() ?? "0") * 100),
    0,
  );
  if (formulaWeightSumBp !== 10_000) {
    throw new ConflictError(
      `Active Developer KPI formula weights must total 100.00% (found ${(formulaWeightSumBp / 100).toFixed(2)}%).`,
    );
  }

  const periodEndInclusive = new Date(
    Date.UTC(
      period.endDate.getUTCFullYear(),
      period.endDate.getUTCMonth(),
      period.endDate.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  // Load raw evidence from PostgreSQL
  const [tasksRaw, deliverablesRaw, approvedAllocationsRaw] = await Promise.all([
    db.task.findMany({
      where: {
        assignments: {
          some: {
            employeeId: employee.id,
            assignedAt: { lte: periodEndInclusive },
            OR: [{ endedAt: null }, { endedAt: { gte: period.startDate } }],
          },
        },
      },
      select: {
        id: true,
        taskCode: true,
        projectId: true,
        deadline: true,
        completedAt: true,
        status: { select: { code: true } },
        subtasks: { select: { id: true }, take: 1 },
        scopeItem: {
          select: {
            scopeVersion: {
              select: { changeRequestId: true },
            },
          },
        },
        project: {
          select: {
            scopeChanges: {
              where: { status: "APPROVED" },
              select: { id: true, reviewedAt: true },
            },
          },
        },
        assignments: {
          where: { employeeId: employee.id },
          orderBy: [{ assignedAt: "asc" }],
          select: {
            employeeId: true,
            contributionShare: true,
            assignedAt: true,
            endedAt: true,
          },
        },
      },
    }),
    db.deliverable.findMany({
      where: {
        OR: [
          { submittedById: employee.id },
          {
            task: {
              assignments: {
                some: {
                  employeeId: employee.id,
                  assignedAt: { lte: periodEndInclusive },
                  OR: [{ endedAt: null }, { endedAt: { gte: period.startDate } }],
                },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        taskId: true,
        projectId: true,
        status: true,
        submittedAt: true,
        approvedAt: true,
        reviews: {
          select: {
            decision: true,
            revisionCause: true,
            isDeveloperFault: true,
            reviewedAt: true,
          },
        },
      },
    }),
    db.responsibilityAllocation.findMany({
      where: {
        employeeId: employee.id,
        status: "APPROVED",
        cancellation: {
          approvalStatus: "APPROVED",
          approvedAt: { gte: period.startDate, lte: periodEndInclusive },
        },
      },
      select: {
        responsibilityShare: true,
        cancellation: {
          select: {
            id: true,
            cancellationCode: true,
            projectId: true,
            approvedAt: true,
            project: { select: { projectCode: true } },
          },
        },
      },
    }),
  ]);

  const tasksEvidence: DeveloperTaskEvidence[] = tasksRaw.map((t) => ({
    taskId: t.id,
    taskCode: t.taskCode,
    projectId: t.projectId,
    deadline: t.deadline,
    statusCode: t.status.code,
    completedAt: t.completedAt,
    isParentTask: t.subtasks.length > 0,
    hasApprovedScopeChange:
      Boolean(t.scopeItem?.scopeVersion?.changeRequestId) || t.project.scopeChanges.length > 0,
    assignments: t.assignments.map((a) => ({
      employeeId: a.employeeId,
      contributionShare: Number(a.contributionShare.toString()),
      assignedAt: a.assignedAt,
      endedAt: a.endedAt,
    })),
  }));

  const deliverablesEvidence: DeveloperDeliverableEvidence[] = deliverablesRaw.map((d) => ({
    deliverableId: d.id,
    taskId: d.taskId,
    projectId: d.projectId,
    status: d.status,
    submittedAt: d.submittedAt,
    approvedAt: d.approvedAt,
    reviews: d.reviews.map((r) => ({
      decision: r.decision,
      revisionCause: r.revisionCause,
      isDeveloperFault: r.isDeveloperFault,
      reviewedAt: r.reviewedAt,
    })),
  }));

  const cancellationEvidence: DeveloperCancellationEvidence[] = approvedAllocationsRaw.map((a) => ({
    cancellationId: a.cancellation.id,
    cancellationCode: a.cancellation.cancellationCode,
    projectId: a.cancellation.projectId,
    projectCode: a.cancellation.project.projectCode,
    responsibilityShare: Number(a.responsibilityShare.toString()),
    approvedAt: a.cancellation.approvedAt ?? new Date(),
  }));

  const computed = computeDeveloperKpiMetrics({
    employeeId: employee.id,
    periodStart: period.startDate,
    periodEnd: period.endDate,
    formulaMetrics: formula.metricDefinitions.map((m) => ({
      metricDefinitionId: m.id,
      metricCode: m.metricCode,
      metricName: m.metricName,
      weight: Number(m.weight?.toString() ?? "0"),
    })),
    tasks: tasksEvidence,
    deliverables: deliverablesEvidence,
    approvedCancellations: cancellationEvidence,
  });

  const now = new Date();
  let createdKpiId: string | null = null;
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    const existingRows = await tx.employeeKpiResult.findMany({
      where: {
        employeeId: employee.id,
        roleId: developerRoleLink.role.id,
        periodId: period.id,
        formulaVersionId: formula.id,
      },
      orderBy: [{ calculationVersion: "desc" }],
      select: { id: true, resultStatus: true, calculationVersion: true },
    });

    if (existingRows.some((r) => r.resultStatus === "PUBLISHED")) {
      throw new ConflictError(
        `A published KPI snapshot already exists for ${employee.user.name} in ${period.periodName} and cannot be overwritten.`,
      );
    }

    if (existingRows.length > 0 && !input.recalculate) {
      throw new ConflictError(
        `A KPI calculation already exists for ${employee.user.name} in ${period.periodName}. Enable explicit recalculation to record a new calculation version.`,
      );
    }

    if (existingRows.length > 0) {
      await tx.employeeKpiResult.updateMany({
        where: {
          employeeId: employee.id,
          roleId: developerRoleLink.role.id,
          periodId: period.id,
          formulaVersionId: formula.id,
          isLatest: true,
        },
        data: { isLatest: false },
      });
    }

    const nextVersion = (existingRows[0]?.calculationVersion ?? 0) + 1;
    const created = await tx.employeeKpiResult.create({
      data: {
        employeeId: employee.id,
        roleId: developerRoleLink.role.id,
        periodId: period.id,
        formulaVersionId: formula.id,
        calculationVersion: nextVersion,
        isLatest: true,
        finalScore: computed.finalScore,
        resultStatus: computed.resultStatus,
        calculatedById: ctx.actor.employeeId!,
        notes: input.notes ?? null,
        calculationEvidence: computed.calculationEvidence as Prisma.InputJsonValue,
        calculatedAt: now,
        metricResults: {
          create: computed.metrics.map((m) => ({
            metricDefinitionId: m.metricDefinitionId,
            rawValue: m.rawValue,
            normalizedScore: m.normalizedScore,
            weightSnapshot: m.weightSnapshot,
            weightedScore: m.weightedScore,
            evidenceSummary: m.evidenceSummary as Prisma.InputJsonValue,
          })),
        },
      },
      select: { id: true },
    });
    createdKpiId = created.id;

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [employee.user.id],
        actorUserId: ctx.actor.userId,
        eventType: "KPI_CALCULATED",
        title: `KPI Calculation Completed (${period.periodName})`,
        message:
          computed.resultStatus === "INSUFFICIENT_DATA"
            ? `Your ${period.periodName} Developer KPI calculation completed with status INSUFFICIENT_DATA.`
            : `Your ${period.periodName} Developer KPI draft v${nextVersion} calculated a score of ${computed.finalScore}%.`,
        entityType: "EMPLOYEE_KPI",
        entityId: created.id,
        actionUrl: `/performance/${employee.id}`,
        dedupeKey: `calc-v${nextVersion}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "EMPLOYEE_KPI",
      entityId: created.id,
      action: "KPI_CALCULATED",
      ipAddress: ctx.ipAddress,
      newValues: {
        employeeId: employee.id,
        periodId: period.id,
        formulaVersionId: formula.id,
        calculationVersion: nextVersion,
        resultStatus: computed.resultStatus,
        finalScore: computed.finalScore,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findKpiResultById(db, createdKpiId!);
  if (!loaded) throw new NotFoundError("Calculated KPI snapshot could not be loaded.");
  return toSnapshotDto(loaded);
}

/**
 * Publishes a calculated Developer KPI snapshot (`PUBLISHED`), permanently locking it from edits
 * via PostgreSQL trigger `trg_protect_published_kpi_snapshot`.
 */
export async function publishKpiSnapshot(
  db: PrismaClient,
  ctx: ServiceContext,
  rawKpiResultId: string,
  rawInput: PublishKpiSnapshotInput = {},
): Promise<DeveloperKpiSnapshotDto> {
  const kpiResultId = parseOrThrow(idSchema, rawKpiResultId);
  const input = parseOrThrow(publishKpiSnapshotSchema, rawInput);
  await assertCanManageKpis(db, ctx.actor, kpiResultId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "employee_kpi_results" WHERE "id" = ${kpiResultId}::uuid FOR UPDATE`;

    const existing = await tx.employeeKpiResult.findUnique({
      where: { id: kpiResultId },
      include: {
        employee: { select: { id: true, userId: true, user: { select: { name: true } } } },
        period: { select: { periodName: true } },
      },
    });
    if (!existing) throw new NotFoundError("KPI calculation record not found.");
    if (existing.resultStatus === "PUBLISHED") {
      throw new ConflictError("This KPI snapshot is already published and immutable.");
    }
    if (existing.resultStatus === "INSUFFICIENT_DATA" || existing.finalScore === null) {
      throw new ConflictError(
        "Snapshots with status INSUFFICIENT_DATA cannot be published as final numerical performance scores.",
      );
    }

    const alreadyPublished = await tx.employeeKpiResult.findFirst({
      where: {
        employeeId: existing.employeeId,
        roleId: existing.roleId,
        periodId: existing.periodId,
        formulaVersionId: existing.formulaVersionId,
        resultStatus: "PUBLISHED",
      },
      select: { id: true },
    });
    if (alreadyPublished) {
      throw new ConflictError(
        "Another snapshot is already published for this employee, period, and formula version.",
      );
    }

    await tx.employeeKpiResult.update({
      where: { id: kpiResultId },
      data: {
        resultStatus: "PUBLISHED",
        publishedAt: now,
        publishedById: ctx.actor.employeeId!,
        ...(input.notes ? { notes: input.notes } : {}),
      },
    });

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [existing.employee.userId],
        actorUserId: ctx.actor.userId,
        eventType: "KPI_SNAPSHOT_PUBLISHED",
        title: `KPI Snapshot Published (${existing.period.periodName})`,
        message: `Your Developer KPI snapshot for ${existing.period.periodName} has been officially published (${existing.finalScore.toString()}%).`,
        entityType: "EMPLOYEE_KPI",
        entityId: kpiResultId,
        actionUrl: `/performance/${existing.employeeId}`,
        dedupeKey: "published",
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "EMPLOYEE_KPI",
      entityId: kpiResultId,
      action: "KPI_SNAPSHOT_PUBLISHED",
      ipAddress: ctx.ipAddress,
      oldValues: { resultStatus: existing.resultStatus },
      newValues: {
        resultStatus: "PUBLISHED",
        finalScore: existing.finalScore.toString(),
        publishedAt: now.toISOString(),
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findKpiResultById(db, kpiResultId);
  if (!loaded) throw new NotFoundError("Published KPI snapshot could not be loaded.");
  return toSnapshotDto(loaded);
}
