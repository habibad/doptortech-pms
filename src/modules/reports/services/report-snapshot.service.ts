import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ReportType } from "@/generated/prisma/enums";
import { serializeCsvDocument, type CsvCellValue } from "@/lib/csv";
import { getReportingEnv } from "@/lib/env.server";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findKpiResults,
  findPersistedReportDetailById,
  findPersistedReports,
  isPrismaUniqueViolation,
  lockReportingPeriodForUpdate,
  type DbClientLike,
} from "@/server/repositories";
import {
  assertCanManageReports,
  assertCanReadReportScope,
  type ReportVisibilityCapabilities,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type {
  CancellationRefundReportDto,
  EmployeePerformanceReportDto,
  ExecutiveOverviewReportDto,
  PersistedReportDetailDto,
  PersistedReportSummaryDto,
  ProjectDeliveryReportDto,
  SalesCrmReportDto,
} from "../types/report.types";
import {
  createMonthlyReportSchema,
  createReportVersionSchema,
  listPersistedReportsQuerySchema,
  publishMonthlyReportSchema,
  type CreateMonthlyReportInput,
  type CreateReportVersionInput,
  type ListPersistedReportsQueryInput,
  type PublishMonthlyReportInput,
} from "../validators/report.validators";
import {
  computeCancellationRefundReportData,
  computeEmployeePerformanceReportData,
  computeExecutiveOverviewData,
  computeProjectDeliveryReportData,
  computeSalesCrmReportData,
} from "./report-analytics.service";
import { addDaysToYmd, formatMonthKeyInTimeZone, getNextMonthStartYmd } from "./reporting-date";

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function toSummaryDto(record: Awaited<ReturnType<typeof findPersistedReports>>[number]): PersistedReportSummaryDto {
  return {
    id: record.id,
    periodId: record.periodId,
    periodName: record.period.periodName,
    periodStartDate: record.period.startDate.toISOString().slice(0, 10),
    periodEndDate: record.period.endDate.toISOString().slice(0, 10),
    reportType: record.reportType,
    reportingTimezone: record.reportingTimezone,
    reportStatus: record.reportStatus,
    versionNumber: record.versionNumber,
    isLatest: record.isLatest,
    notes: record.notes,
    generatedAt: record.generatedAt.toISOString(),
    generatedByName: record.generatedBy.user.name,
    publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
    publishedByName: record.publishedBy?.user.name ?? null,
    filtersJson:
      record.filtersJson && typeof record.filtersJson === "object"
        ? (record.filtersJson as Record<string, unknown>)
        : null,
  };
}

function buildMetricRowsFromPayload(
  reportId: string,
  reportType: ReportType,
  payload: unknown,
): Prisma.MonthlyReportMetricCreateManyInput[] {
  const rows: Prisma.MonthlyReportMetricCreateManyInput[] = [];
  const push = (metricCode: string, dimensionType: string, dimensionValue: string, metricValue: number) => {
    if (!Number.isFinite(metricValue)) return;
    rows.push({
      reportId,
      metricCode,
      dimensionType,
      dimensionValue: dimensionValue.slice(0, 160),
      metricValue,
    });
  };

  if (reportType === "MONTHLY_EXECUTIVE") {
    const p = payload as ExecutiveOverviewReportDto;
    push("QUERIES_RECEIVED", "TOTAL", "ALL", p.operational.totalQueriesReceived);
    push("QUERIES_QUALIFIED", "TOTAL", "ALL", p.operational.qualifiedQueries);
    push("DEALS_CONFIRMED", "TOTAL", "ALL", p.operational.confirmedDeals);
    push("PROJECTS_LAUNCHED", "TOTAL", "ALL", p.operational.projectsLaunched);
    push("PROJECTS_DELIVERED", "TOTAL", "ALL", p.operational.projectsDelivered);
    push("PROJECTS_CANCELLED", "TOTAL", "ALL", p.operational.projectsCancelled);
    push("COHORT_QUERIES", "COHORT", p.cohortConversion.cohortMonthLabel, p.cohortConversion.queriesInCohort);
    push("COHORT_WON_DEALS", "COHORT", p.cohortConversion.cohortMonthLabel, p.cohortConversion.wonFromCohort);
    if (p.operational.processedRefundAmount !== null) {
      push("REFUNDS_PROCESSED", "TOTAL", p.window.currency, p.operational.processedRefundAmount);
    }
    for (const svc of p.servicePerformance) {
      push("SERVICE_DEAL_BUDGET", "SERVICE", svc.serviceName, svc.confirmedBudget);
    }
  } else if (reportType === "SALES_CRM") {
    const p = payload as SalesCrmReportDto;
    push("QUERIES_RECEIVED", "TOTAL", "ALL", p.summary.totalQueriesReceived);
    push("DEALS_CONFIRMED", "TOTAL", "ALL", p.summary.confirmedDeals);
    push("DEALS_LOST", "TOTAL", "ALL", p.summary.lostDeals);
    push("CONFIRMED_DEAL_VALUE", "TOTAL", p.window.currency, p.summary.confirmedDealValue);
    for (const ls of p.byLeadSource) {
      push("SOURCE_QUERIES", "LEAD_SOURCE", ls.leadSourceName, ls.queriesCount);
      push("SOURCE_WON_DEALS", "LEAD_SOURCE", ls.leadSourceName, ls.confirmedDealsCount);
    }
  } else if (reportType === "PROJECT_DELIVERY") {
    const p = payload as ProjectDeliveryReportDto;
    push("PORTFOLIO_PROJECTS", "TOTAL", "ALL", p.summary.totalPortfolioProjects);
    push("PROJECTS_LAUNCHED", "TOTAL", "ALL", p.summary.projectsLaunchedInPeriod);
    push("PROJECTS_DELIVERED", "TOTAL", "ALL", p.summary.projectsDeliveredInPeriod);
    push("OVERDUE_TASKS", "TOTAL", "ALL", p.summary.overdueTasksCount);
    push("DELIVERABLES_APPROVED", "TOTAL", "ALL", p.summary.deliverablesApprovedInPeriod);
  } else if (reportType === "EMPLOYEE_PERFORMANCE") {
    const p = payload as EmployeePerformanceReportDto;
    push("PUBLISHED_KPI_EMPLOYEES", "TOTAL", "DEVELOPER", p.developerKpis.length);
  } else if (reportType === "CANCELLATION_REFUND") {
    const p = payload as CancellationRefundReportDto;
    push("CANCELLATION_REQUESTS", "TOTAL", "ALL", p.cancellationsSummary.requestsCreatedInPeriod);
    push("CANCELLATIONS_APPROVED", "TOTAL", "ALL", p.cancellationsSummary.approvedInPeriod);
    if (p.refundsSummary.processedRefundAmount !== null) {
      push("REFUNDS_PROCESSED", "TOTAL", p.window.currency, p.refundsSummary.processedRefundAmount);
    }
  }

  return rows;
}

async function resolveOrCreatePeriodTx(
  tx: DbClientLike,
  opts: { periodId?: string; month?: string; reportingTimezone: string },
) {
  if (opts.periodId) {
    const period = await tx.reportingPeriod.findUnique({
      where: { id: opts.periodId },
      select: { id: true, periodName: true, startDate: true, endDate: true },
    });
    if (!period) {
      throw new NotFoundError("Reporting period not found.");
    }
    return period;
  }

  const monthKey = opts.month ?? formatMonthKeyInTimeZone(new Date(), opts.reportingTimezone);
  const startYmd = `${monthKey}-01`;
  const nextYmd = getNextMonthStartYmd(monthKey);
  const endYmd = addDaysToYmd(nextYmd, -1);
  const startDate = new Date(`${startYmd}T00:00:00.000Z`);
  const endDate = new Date(`${endYmd}T00:00:00.000Z`);

  const existing = await tx.reportingPeriod.findFirst({
    where: {
      startDate,
      endDate,
      periodType: "MONTHLY",
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, periodName: true, startDate: true, endDate: true },
  });
  if (existing) {
    return existing;
  }

  const periodName = `${monthKey} Monthly`;
  const named = await tx.reportingPeriod.findUnique({
    where: { periodName },
    select: { id: true, periodName: true, startDate: true, endDate: true },
  });
  if (named) {
    return named;
  }

  return tx.reportingPeriod.create({
    data: {
      periodName,
      startDate,
      endDate,
      periodType: "MONTHLY",
      status: "OPEN",
    },
    select: { id: true, periodName: true, startDate: true, endDate: true },
  });
}

async function computePayloadByType(
  tx: DbClientLike,
  ctx: ServiceContext,
  caps: ReportVisibilityCapabilities,
  opts: {
    reportType: ReportType;
    periodId: string;
    timezone: string;
    serviceId?: string;
    leadSourceId?: string;
  },
) {
  const filters = {
    periodId: opts.periodId,
    timezone: opts.timezone,
    ...(opts.serviceId ? { serviceId: opts.serviceId } : {}),
    ...(opts.leadSourceId ? { leadSourceId: opts.leadSourceId } : {}),
  };
  switch (opts.reportType) {
    case "MONTHLY_EXECUTIVE":
      return computeExecutiveOverviewData(tx, ctx, caps, filters);
    case "SALES_CRM":
      return computeSalesCrmReportData(tx, filters);
    case "PROJECT_DELIVERY":
      return computeProjectDeliveryReportData(tx, filters);
    case "EMPLOYEE_PERFORMANCE":
      return computeEmployeePerformanceReportData(tx, caps, filters);
    case "CANCELLATION_REFUND":
      return computeCancellationRefundReportData(tx, caps, filters);
  }
}

function redactSnapshotForActor(
  reportType: ReportType,
  payload: unknown,
  caps: ReportVisibilityCapabilities,
): unknown {
  if (!payload || typeof payload !== "object") {
    return payload;
  }

  if (reportType === "MONTHLY_EXECUTIVE") {
    const clone = structuredClone(payload) as ExecutiveOverviewReportDto;
    if (!caps.canViewFinancialRefunds) {
      clone.operational.approvedRefundAmount = null;
      clone.operational.processedRefundAmount = null;
      clone.cancellationReasons = clone.cancellationReasons.map((r) => ({
        ...r,
        approvedRefundAmount: null,
      }));
    }
    if (!caps.canViewDeveloperKpis) {
      clone.kpiOverview = {
        ...clone.kpiOverview,
        redacted: true,
        averagePublishedScore: null,
        publishedDevelopers: [],
      };
    }
    return clone;
  }

  if (reportType === "EMPLOYEE_PERFORMANCE") {
    const clone = structuredClone(payload) as EmployeePerformanceReportDto;
    if (!caps.canViewDeveloperKpis) {
      clone.canViewDeveloperKpis = false;
      clone.developerKpis = [];
    }
    if (!caps.canViewSalesWorkload) {
      clone.canViewSalesWorkload = false;
      clone.salesWorkload = [];
    }
    return clone;
  }

  if (reportType === "CANCELLATION_REFUND") {
    const clone = structuredClone(payload) as CancellationRefundReportDto;
    if (!caps.canViewFinancialRefunds) {
      clone.canViewFinancialRefunds = false;
      clone.cancellationsByReason = clone.cancellationsByReason.map((r) => ({
        ...r,
        approvedRefundAmount: null,
      }));
      clone.refundsSummary = {
        redacted: true,
        approvedRefundLimitTotal: null,
        processedRefundAmount: null,
        pendingOrReviewRefundAmount: null,
        failedRefundCount: null,
        failedRefundAmount: null,
        rejectedRefundCount: null,
        rejectedRefundAmount: null,
      };
      clone.refundsByPaymentMethod = [];
      clone.monthlyRefundTrends = [];
      clone.refundLedgerHistory = [];
    }
    return clone;
  }

  return payload;
}

export async function listPersistedMonthlyReports(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<ListPersistedReportsQueryInput> = {},
): Promise<PersistedReportSummaryDto[]> {
  const query = parseOrThrow(listPersistedReportsQuerySchema, rawQuery);
  const scope = query.reportType ?? "MONTHLY_EXECUTIVE";
  await assertCanReadReportScope(db, ctx.actor, scope, { ipAddress: ctx.ipAddress });

  const records = await findPersistedReports(db, {
    periodId: query.periodId,
    reportType: query.reportType,
  });

  return records.map(toSummaryDto);
}

export async function getPersistedMonthlyReportDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawReportId: string,
): Promise<PersistedReportDetailDto> {
  const reportId = parseOrThrow(idSchema, rawReportId);
  const record = await findPersistedReportDetailById(db, reportId);
  if (!record) {
    throw new NotFoundError("Report snapshot not found.");
  }

  const caps = await assertCanReadReportScope(db, ctx.actor, record.reportType, {
    ipAddress: ctx.ipAddress,
  });

  return {
    ...toSummaryDto(record),
    snapshotPayload: redactSnapshotForActor(record.reportType, record.snapshotPayload, caps),
  };
}

/**
 * Generates or recalculates an immutable-ready DRAFT MonthlyReport snapshot for a period & report type.
 * If the latest version for (periodId, reportType) is already PUBLISHED, rejects silent modification and requires explicit versioning.
 */
export async function createOrRecalculateMonthlyReport(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateMonthlyReportInput,
): Promise<PersistedReportDetailDto> {
  const input = parseOrThrow(createMonthlyReportSchema, rawInput);
  await assertCanManageReports(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to generate reports.");
  }
  const actorEmpId = ctx.actor.employeeId;
  const reportingEnv = getReportingEnv();
  const reportingTimezone = input.timezone ?? reportingEnv.reportingTimezone;

  const fullCaps: ReportVisibilityCapabilities = {
    canPublishReports: true,
    canViewSalesAnalytics: true,
    canViewProjectAnalytics: true,
    canViewDeveloperKpis: true,
    canViewSalesWorkload: true,
    canViewCancellationStats: true,
    canViewFinancialRefunds: true,
  };

  let savedReportId = "";
  try {
    await runInTransaction(db, async (tx) => {
      const period = await resolveOrCreatePeriodTx(tx, {
        periodId: input.periodId,
        month: input.month,
        reportingTimezone,
      });

      await lockReportingPeriodForUpdate(tx, period.id);

      const existingVersions = await tx.monthlyReport.findMany({
        where: { periodId: period.id, reportType: input.reportType },
        orderBy: [{ versionNumber: "desc" }],
        select: { id: true, versionNumber: true, reportStatus: true, isLatest: true },
      });

      const draft = existingVersions.find((v) => v.reportStatus === "DRAFT");
      const latest = existingVersions[0];

      if (!draft && latest && latest.reportStatus === "PUBLISHED") {
        throw new ConflictError(
          `Report ${input.reportType} v${latest.versionNumber} for ${period.periodName} is already PUBLISHED and immutable. Create a new correction version instead.`,
        );
      }

      const payload = await computePayloadByType(tx, ctx, fullCaps, {
        reportType: input.reportType,
        periodId: period.id,
        timezone: reportingTimezone,
        serviceId: input.serviceId,
        leadSourceId: input.leadSourceId,
      });

      const filtersMeta = {
        periodId: period.id,
        serviceId: input.serviceId ?? null,
        leadSourceId: input.leadSourceId ?? null,
        reportingTimezone,
      };

      const officialKpis =
        input.reportType === "MONTHLY_EXECUTIVE" || input.reportType === "EMPLOYEE_PERFORMANCE"
          ? await findKpiResults(tx, { periodId: period.id, latestOnly: true })
          : [];

      if (draft) {
        if (!input.recalculateDraft) {
          throw new ConflictError(
            `Draft v${draft.versionNumber} already exists for ${period.periodName}. Enable recalculateDraft to refresh it.`,
          );
        }

        await tx.monthlyReport.update({
          where: { id: draft.id },
          data: {
            reportingTimezone,
            generatedById: actorEmpId,
            generatedAt: new Date(),
            notes: input.notes ?? undefined,
            filtersJson: toJsonValue(filtersMeta),
            snapshotPayload: toJsonValue(payload),
          },
        });

        await tx.monthlyReportMetric.deleteMany({ where: { reportId: draft.id } });
        await tx.monthlyEmployeeReport.deleteMany({ where: { reportId: draft.id } });

        const metricRows = buildMetricRowsFromPayload(draft.id, input.reportType, payload);
        if (metricRows.length > 0) {
          await tx.monthlyReportMetric.createMany({ data: metricRows });
        }
        if (officialKpis.length > 0) {
          await tx.monthlyEmployeeReport.createMany({
            data: officialKpis.map((k) => ({
              reportId: draft.id,
              employeeId: k.employeeId,
              kpiResultId: k.id,
              finalScore: k.finalScore,
              resultStatus: k.resultStatus,
              performanceSummary: toJsonValue({
                periodName: k.period.periodName,
                formulaVersionName: k.formulaVersion.versionName,
                calculationVersion: k.calculationVersion,
              }),
            })),
          });
        }

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "MONTHLY_REPORT",
          entityId: draft.id,
          action: "REPORT_RECALCULATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            periodId: period.id,
            reportType: input.reportType,
            versionNumber: draft.versionNumber,
            reportingTimezone,
          },
        });

        savedReportId = draft.id;
        return;
      }

      const nextVersion = (latest?.versionNumber ?? 0) + 1;
      const created = await tx.monthlyReport.create({
        data: {
          periodId: period.id,
          reportType: input.reportType,
          reportingTimezone,
          generatedById: actorEmpId,
          reportStatus: "DRAFT",
          versionNumber: nextVersion,
          isLatest: true,
          notes: input.notes ?? null,
          filtersJson: toJsonValue(filtersMeta),
          snapshotPayload: toJsonValue(payload),
        },
        select: { id: true },
      });

      const metricRows = buildMetricRowsFromPayload(created.id, input.reportType, payload);
      if (metricRows.length > 0) {
        await tx.monthlyReportMetric.createMany({ data: metricRows });
      }
      if (officialKpis.length > 0) {
        await tx.monthlyEmployeeReport.createMany({
          data: officialKpis.map((k) => ({
            reportId: created.id,
            employeeId: k.employeeId,
            kpiResultId: k.id,
            finalScore: k.finalScore,
            resultStatus: k.resultStatus,
            performanceSummary: toJsonValue({
              periodName: k.period.periodName,
              formulaVersionName: k.formulaVersion.versionName,
              calculationVersion: k.calculationVersion,
            }),
          })),
        });
      }

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "MONTHLY_REPORT",
        entityId: created.id,
        action: "REPORT_GENERATED",
        ipAddress: ctx.ipAddress,
        newValues: {
          periodId: period.id,
          reportType: input.reportType,
          versionNumber: nextVersion,
          reportingTimezone,
        },
      });

      savedReportId = created.id;
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("Concurrent report creation conflicted; retry after refreshing versions.");
    }
    throw error;
  }

  return getPersistedMonthlyReportDetail(db, ctx, savedReportId);
}

/**
 * Creates a brand-new Draft correction version (vN+1) from a PUBLISHED report without modifying vN.
 */
export async function createReportCorrectionVersion(
  db: PrismaClient,
  ctx: ServiceContext,
  rawReportId: string,
  rawInput: CreateReportVersionInput = {},
): Promise<PersistedReportDetailDto> {
  const sourceReportId = parseOrThrow(idSchema, rawReportId);
  const input = parseOrThrow(createReportVersionSchema, rawInput);
  await assertCanManageReports(db, ctx.actor, sourceReportId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to create report versions.");
  }
  const actorEmpId = ctx.actor.employeeId;

  const fullCaps: ReportVisibilityCapabilities = {
    canPublishReports: true,
    canViewSalesAnalytics: true,
    canViewProjectAnalytics: true,
    canViewDeveloperKpis: true,
    canViewSalesWorkload: true,
    canViewCancellationStats: true,
    canViewFinancialRefunds: true,
  };

  let createdId = "";
  try {
    await runInTransaction(db, async (tx) => {
      const source = await tx.monthlyReport.findUnique({
        where: { id: sourceReportId },
        select: {
          id: true,
          periodId: true,
          reportType: true,
          reportingTimezone: true,
          reportStatus: true,
          versionNumber: true,
          filtersJson: true,
        },
      });
      if (!source) {
        throw new NotFoundError("Source report not found.");
      }

      await lockReportingPeriodForUpdate(tx, source.periodId);

      const siblings = await tx.monthlyReport.findMany({
        where: { periodId: source.periodId, reportType: source.reportType },
        orderBy: [{ versionNumber: "desc" }],
        select: { id: true, versionNumber: true, reportStatus: true, isLatest: true },
      });

      const activeDraft = siblings.find((s) => s.reportStatus === "DRAFT");
      if (activeDraft) {
        throw new ConflictError(
          `A draft version (v${activeDraft.versionNumber}) already exists for this period and report type.`,
        );
      }

      if (source.reportStatus !== "PUBLISHED") {
        throw new BadRequestError("Only PUBLISHED reports require creating a new correction version.");
      }

      const maxVersion = siblings[0]?.versionNumber ?? source.versionNumber;
      const nextVersion = maxVersion + 1;
      const tz = input.timezone ?? source.reportingTimezone;
      const srcFilters =
        source.filtersJson && typeof source.filtersJson === "object"
          ? (source.filtersJson as Record<string, unknown>)
          : {};

      const payload = await computePayloadByType(tx, ctx, fullCaps, {
        reportType: source.reportType,
        periodId: source.periodId,
        timezone: tz,
        serviceId: typeof srcFilters.serviceId === "string" ? srcFilters.serviceId : undefined,
        leadSourceId:
          typeof srcFilters.leadSourceId === "string" ? srcFilters.leadSourceId : undefined,
      });

      for (const prevLatest of siblings.filter((s) => s.isLatest)) {
        await tx.monthlyReport.update({
          where: { id: prevLatest.id },
          data: { isLatest: false },
        });
      }

      const created = await tx.monthlyReport.create({
        data: {
          periodId: source.periodId,
          reportType: source.reportType,
          reportingTimezone: tz,
          generatedById: actorEmpId,
          reportStatus: "DRAFT",
          versionNumber: nextVersion,
          isLatest: true,
          notes: input.notes ?? `Correction version derived from v${source.versionNumber}.`,
          filtersJson: toJsonValue({ ...srcFilters, reportingTimezone: tz }),
          snapshotPayload: toJsonValue(payload),
        },
        select: { id: true },
      });

      const metricRows = buildMetricRowsFromPayload(created.id, source.reportType, payload);
      if (metricRows.length > 0) {
        await tx.monthlyReportMetric.createMany({ data: metricRows });
      }

      if (source.reportType === "MONTHLY_EXECUTIVE" || source.reportType === "EMPLOYEE_PERFORMANCE") {
        const officialKpis = await findKpiResults(tx, {
          periodId: source.periodId,
          latestOnly: true,
        });
        if (officialKpis.length > 0) {
          await tx.monthlyEmployeeReport.createMany({
            data: officialKpis.map((k) => ({
              reportId: created.id,
              employeeId: k.employeeId,
              kpiResultId: k.id,
              finalScore: k.finalScore,
              resultStatus: k.resultStatus,
              performanceSummary: toJsonValue({
                periodName: k.period.periodName,
                formulaVersionName: k.formulaVersion.versionName,
                calculationVersion: k.calculationVersion,
              }),
            })),
          });
        }
      }

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "MONTHLY_REPORT",
        entityId: created.id,
        action: "REPORT_VERSION_CREATED",
        ipAddress: ctx.ipAddress,
        oldValues: { sourceReportId, sourceVersion: source.versionNumber },
        newValues: { versionNumber: nextVersion, reportingTimezone: tz },
      });

      createdId = created.id;
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("Concurrent report version creation conflicted.");
    }
    throw error;
  }

  return getPersistedMonthlyReportDetail(db, ctx, createdId);
}

/**
 * Publishes a DRAFT report snapshot cleanly and makes it permanently immutable in PostgreSQL.
 */
export async function publishMonthlyReport(
  db: PrismaClient,
  ctx: ServiceContext,
  rawReportId: string,
  rawInput: PublishMonthlyReportInput = {},
): Promise<PersistedReportDetailDto> {
  const reportId = parseOrThrow(idSchema, rawReportId);
  const input = parseOrThrow(publishMonthlyReportSchema, rawInput);
  await assertCanManageReports(db, ctx.actor, reportId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to publish reports.");
  }
  const actorEmpId = ctx.actor.employeeId;

  await runInTransaction(db, async (tx) => {
    const existing = await tx.monthlyReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        periodId: true,
        reportType: true,
        reportStatus: true,
        versionNumber: true,
        notes: true,
      },
    });
    if (!existing) {
      throw new NotFoundError("Report draft not found.");
    }

    await lockReportingPeriodForUpdate(tx, existing.periodId);

    const lockedRow = await tx.monthlyReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { id: true, reportStatus: true, notes: true },
    });

    if (lockedRow.reportStatus === "PUBLISHED") {
      throw new ConflictError("This report version is already PUBLISHED and immutable.");
    }

    await tx.monthlyReport.update({
      where: { id: reportId },
      data: {
        reportStatus: "PUBLISHED",
        publishedById: actorEmpId,
        publishedAt: new Date(),
        ...(input.notes ? { notes: input.notes } : {}),
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "MONTHLY_REPORT",
      entityId: reportId,
      action: "REPORT_PUBLISHED",
      ipAddress: ctx.ipAddress,
      oldValues: { reportStatus: "DRAFT" },
      newValues: {
        reportStatus: "PUBLISHED",
        versionNumber: existing.versionNumber,
        reportType: existing.reportType,
      },
    });
  });

  return getPersistedMonthlyReportDetail(db, ctx, reportId);
}

function findMetricScore(
  metrics: EmployeePerformanceReportDto["developerKpis"][number]["metrics"],
  metricCode: string,
): number | string {
  const found = metrics.find((m) => m.metricCode === metricCode);
  return found ? found.normalizedScore : "N/A";
}

function appendStructuredReportRows(
  rows: CsvCellValue[][],
  reportType: ReportType,
  periodName: string,
  payload: unknown,
): void {
  if (!payload || typeof payload !== "object") {
    return;
  }

  if (reportType === "MONTHLY_EXECUTIVE") {
    const p = payload as ExecutiveOverviewReportDto;
    rows.push(
      ["Section", "Metric", "Value"],
      ["Operational", "Total Queries Received", p.operational.totalQueriesReceived],
      ["Operational", "Assigned Queries", p.operational.assignedQueries],
      ["Operational", "Qualified Queries", p.operational.qualifiedQueries],
      ["Operational", "Confirmed Deals", p.operational.confirmedDeals],
      ["Operational", "Lost Deals", p.operational.lostDeals],
      ["Operational", "Confirmed Deal Value", p.operational.confirmedDealValue],
      ["Operational", "Projects Launched", p.operational.projectsLaunched],
      ["Operational", "Projects Delivered", p.operational.projectsDelivered],
      ["Operational", "Active Projects", p.operational.activeProjects],
      ["Operational", "Projects Cancelled", p.operational.projectsCancelled],
      ["Operational", "Overdue Tasks", p.operational.overdueTasksCount],
      [
        "Operational",
        "Approved Refund Amount",
        p.operational.approvedRefundAmount !== null ? p.operational.approvedRefundAmount : "REDACTED",
      ],
      [
        "Operational",
        "Processed Refund Amount",
        p.operational.processedRefundAmount !== null ? p.operational.processedRefundAmount : "REDACTED",
      ],
      [
        "Operational",
        "Avg Delivery Duration (Days)",
        p.operational.avgDeliveryDurationDays !== null ? p.operational.avgDeliveryDurationDays : "N/A",
      ],
      ["Comparison", "Queries Received Delta", p.previousMonthComparison.queriesReceived.delta],
      ["Comparison", "Confirmed Deals Delta", p.previousMonthComparison.confirmedDeals.delta],
      ["Comparison", "Projects Launched Delta", p.previousMonthComparison.projectsLaunched.delta],
      ["Comparison", "Projects Delivered Delta", p.previousMonthComparison.projectsDelivered.delta],
      ["Cohort", "Cohort Month", p.cohortConversion.cohortMonthLabel],
      ["Cohort", "Queries in Cohort", p.cohortConversion.queriesInCohort],
      ["Cohort", "Qualified from Cohort", p.cohortConversion.qualifiedFromCohort],
      ["Cohort", "Won Deals from Cohort", p.cohortConversion.wonFromCohort],
      ["Cohort", "Launched from Cohort", p.cohortConversion.launchedFromCohort],
      ["Cohort", "Delivered from Cohort", p.cohortConversion.deliveredFromCohort],
    );

    if (!p.kpiOverview.redacted && p.kpiOverview.publishedDevelopers.length > 0) {
      rows.push(
        [],
        [
          "Developer KPI Overview",
          "Employee ID",
          "Employee Name",
          "Designation",
          "Period",
          "KPI Status",
          "KPI Score",
          "Formula",
          "Calculation Version",
          "Published At",
        ],
      );
      for (const dev of p.kpiOverview.publishedDevelopers) {
        rows.push([
          "Developer KPI",
          dev.employeeId,
          dev.employeeName,
          dev.designation,
          dev.periodName,
          dev.resultStatus,
          dev.finalScore ?? "INSUFFICIENT_DATA",
          dev.formulaVersionName,
          dev.calculationVersion,
          dev.publishedAt ?? "",
        ]);
      }
    }

    if (p.servicePerformance.length > 0) {
      rows.push(
        [],
        [
          "Service Performance",
          "Service",
          "Queries",
          "Confirmed Deals",
          "Confirmed Budget",
          "Projects",
          "Delivered",
        ],
      );
      for (const s of p.servicePerformance) {
        rows.push([
          "Service",
          s.serviceName,
          s.queriesCount,
          s.confirmedDealsCount,
          s.confirmedBudget,
          s.projectsCount,
          s.deliveredProjectsCount,
        ]);
      }
    }
    return;
  }

  if (reportType === "EMPLOYEE_PERFORMANCE") {
    const p = payload as EmployeePerformanceReportDto;
    rows.push(
      ["Formula Governance", "Role / Formula", "Version", "Status"],
      [
        "Approved Formula",
        p.approvedDeveloperFormula.versionName,
        `v${p.approvedDeveloperFormula.versionNumber}`,
        p.approvedDeveloperFormula.status,
      ],
    );
    for (const f of p.unconfiguredRoleFormulas) {
      rows.push(["Provisional Formula", `${f.roleCode} (${f.versionName})`, "", f.status]);
    }

    if (p.canViewDeveloperKpis) {
      rows.push(
        [],
        [
          "Developer KPIs",
          "Employee ID",
          "Employee Name",
          "Designation",
          "Department",
          "Reporting Month",
          "KPI Status",
          "KPI Score",
          "Approved Deliverable Completion",
          "On-time Task Completion",
          "Revision / Rework Score",
          "Responsibility-based Cancellation Impact",
          "Formula Version",
          "Calculation Version",
          "Published At",
        ],
      );
      for (const kpi of p.developerKpis) {
        rows.push([
          "Developer KPI",
          kpi.employeeId,
          kpi.employeeName,
          kpi.designation,
          kpi.departmentName,
          kpi.periodName || periodName,
          kpi.resultStatus,
          kpi.finalScore ?? "INSUFFICIENT_DATA",
          findMetricScore(kpi.metrics, "APPROVED_DELIVERABLE_COMPLETION"),
          findMetricScore(kpi.metrics, "ONTIME_TASK_COMPLETION"),
          findMetricScore(kpi.metrics, "REVISION_REWORK_SCORE"),
          findMetricScore(kpi.metrics, "CANCELLATION_IMPACT"),
          kpi.formulaVersionName,
          kpi.calculationVersion,
          kpi.publishedAt ?? "",
        ]);
      }
    } else {
      rows.push([], ["Developer KPIs", "Visibility", "REDACTED"]);
    }

    if (p.canViewSalesWorkload) {
      rows.push(
        [],
        [
          "Sales Workload",
          "Employee ID",
          "Employee Name",
          "Designation",
          "Assigned Queries",
          "Confirmed Deals",
          "Confirmed Deal Value",
          "Client Interactions",
          "Submitted Handovers",
          "KPI Formula Status",
        ],
      );
      for (const sw of p.salesWorkload) {
        rows.push([
          "Sales Workload",
          sw.employeeId,
          sw.employeeName,
          sw.designation,
          sw.assignedQueriesCount,
          sw.confirmedDealsCount,
          sw.confirmedDealValue,
          sw.clientInteractionsCount,
          sw.submittedHandoversCount,
          sw.formulaStatus,
        ]);
      }
    }
    return;
  }

  if (reportType === "SALES_CRM") {
    const p = payload as SalesCrmReportDto;
    rows.push(
      ["Sales Summary", "Metric", "Value"],
      ["Summary", "Total Queries Received", p.summary.totalQueriesReceived],
      ["Summary", "Assigned Queries", p.summary.assignedQueriesInPeriod],
      ["Summary", "Qualified Queries", p.summary.qualifiedQueriesInPeriod],
      ["Summary", "Unqualified Queries", p.summary.unqualifiedQueriesInPeriod],
      ["Summary", "Proposals Created", p.summary.proposalsCreated],
      ["Summary", "Confirmed Deals", p.summary.confirmedDeals],
      ["Summary", "Lost Deals", p.summary.lostDeals],
      ["Summary", "Confirmed Deal Value", p.summary.confirmedDealValue],
      ["Summary", "Estimated Pipeline Value", p.summary.estimatedPipelineValue],
      ["Summary", "Operational Conversion (%)", p.summary.operationalConversionPercent ?? "N/A"],
      ["Summary", "Cohort Conversion (%)", p.summary.cohortConversionPercent ?? "N/A"],
      [],
      [
        "Lead Source",
        "Source Name",
        "Queries",
        "Qualified",
        "Confirmed Deals",
        "Confirmed Budget",
        "Operational Conversion (%)",
      ],
      ...p.byLeadSource.map((ls) => [
        "Lead Source",
        ls.leadSourceName,
        ls.queriesCount,
        ls.qualifiedCount,
        ls.confirmedDealsCount,
        ls.confirmedBudget,
        ls.operationalConversionPercent ?? "N/A",
      ]),
      [],
      [
        "Sales Member",
        "Employee ID",
        "Employee Name",
        "Assigned Queries",
        "Activities",
        "Interactions",
        "Proposals",
        "Confirmed Deals",
        "Confirmed Value",
      ],
      ...p.bySalesMember.map((sm) => [
        "Sales Member",
        sm.employeeId,
        sm.employeeName,
        sm.assignedQueriesCount,
        sm.activitiesLoggedCount,
        sm.clientInteractionsCount,
        sm.proposalsCreatedCount,
        sm.confirmedDealsCount,
        sm.confirmedDealValue,
      ]),
      [],
      ["Recent Deals", "Deal Code", "Query Code", "Client", "Status", "Confirmed Budget", "Currency", "Event At"],
      ...p.recentDeals.map((d) => [
        "Deal",
        d.dealCode,
        d.queryCode,
        d.clientName,
        d.status,
        d.confirmedBudget,
        d.currency,
        d.eventAt,
      ]),
    );
    return;
  }

  if (reportType === "PROJECT_DELIVERY") {
    const p = payload as ProjectDeliveryReportDto;
    rows.push(
      ["Project Summary", "Metric", "Value"],
      ["Summary", "Total Portfolio Projects", p.summary.totalPortfolioProjects],
      ["Summary", "Projects Launched in Period", p.summary.projectsLaunchedInPeriod],
      ["Summary", "Projects Delivered in Period", p.summary.projectsDeliveredInPeriod],
      ["Summary", "Projects Cancelled in Period", p.summary.projectsCancelledInPeriod],
      ["Summary", "Active Projects", p.summary.activeProjectsCount],
      ["Summary", "Task-100% Pending Delivery", p.summary.taskCompletedPendingDeliveryCount],
      ["Summary", "Overdue Tasks", p.summary.overdueTasksCount],
      ["Summary", "Deliverables Submitted", p.summary.deliverablesSubmittedInPeriod],
      ["Summary", "Deliverables Approved", p.summary.deliverablesApprovedInPeriod],
      ["Summary", "Scope Changes Requested", p.summary.scopeChangesRequestedInPeriod],
      [],
      [
        "Portfolio Project",
        "Project Code",
        "Title",
        "Client",
        "Project Manager",
        "Status",
        "Weighted Progress (%)",
        "Launch Date",
        "Deadline",
        "Delivered At",
        "Overdue",
      ],
      ...p.portfolioProjects.map((pr) => [
        "Project",
        pr.projectCode,
        pr.title,
        pr.clientName,
        pr.projectManagerName,
        pr.status,
        pr.weightedProgressPercent,
        pr.launchDate,
        pr.deadline,
        pr.deliveredAt ?? "",
        pr.isOverdue,
      ]),
      [],
      [
        "Project Manager Workload",
        "Employee ID",
        "Employee Name",
        "Total Projects",
        "Active Projects",
        "Delivered Projects",
        "Avg Progress (%)",
      ],
      ...p.byProjectManager.map((pm) => [
        "PM",
        pm.employeeId,
        pm.employeeName,
        pm.totalProjects,
        pm.activeProjects,
        pm.deliveredProjects,
        pm.avgProgressPercent ?? "N/A",
      ]),
    );
    return;
  }

  if (reportType === "CANCELLATION_REFUND") {
    const p = payload as CancellationRefundReportDto;
    rows.push(
      ["Cancellation Summary", "Metric", "Value"],
      ["Cancellations", "Requests Created", p.cancellationsSummary.requestsCreatedInPeriod],
      ["Cancellations", "Approved in Period", p.cancellationsSummary.approvedInPeriod],
      ["Cancellations", "Rejected in Period", p.cancellationsSummary.rejectedInPeriod],
      ["Cancellations", "Pending Review", p.cancellationsSummary.pendingReviewCount],
      [],
      ["Cancellation Reason", "Reason Code", "Reason Name", "Count", "Approved Refund Amount"],
      ...p.cancellationsByReason.map((r) => [
        "Reason",
        r.reasonCode,
        r.reasonName,
        r.cancellationsCount,
        r.approvedRefundAmount !== null ? r.approvedRefundAmount : "REDACTED",
      ]),
      [],
      ["Responsibility Attribution", "Employee ID", "Employee Name", "Designation", "Cases", "Total Share Points", "Average Share (%)"],
      ...p.responsibilityByEmployee.map((e) => [
        "Responsibility",
        e.employeeId,
        e.employeeName,
        e.designation,
        e.casesCount,
        e.totalSharePoints,
        e.averageSharePercent ?? "N/A",
      ]),
    );

    if (p.canViewFinancialRefunds && !p.refundsSummary.redacted) {
      rows.push(
        [],
        ["Refund Summary", "Metric", "Value"],
        ["Refunds", "Approved Refund Limit Total", p.refundsSummary.approvedRefundLimitTotal ?? 0],
        ["Refunds", "Processed Refund Amount", p.refundsSummary.processedRefundAmount ?? 0],
        ["Refunds", "Pending / Under Review Amount", p.refundsSummary.pendingOrReviewRefundAmount ?? 0],
        ["Refunds", "Failed Refunds Count", p.refundsSummary.failedRefundCount ?? 0],
        ["Refunds", "Rejected Refunds Count", p.refundsSummary.rejectedRefundCount ?? 0],
        [],
        [
          "Refund Ledger",
          "Refund Code",
          "Cancellation Code",
          "Project Code",
          "Status",
          "Refund Amount",
          "Currency",
          "Payment Method",
          "Payment Reference",
          "Processed At",
        ],
        ...p.refundLedgerHistory.map((rf) => [
          "Refund",
          rf.refundCode,
          rf.cancellationCode,
          rf.projectCode,
          rf.status,
          rf.refundAmount,
          rf.currency,
          rf.paymentMethod ?? "",
          rf.paymentReference ?? "",
          rf.processedAt ?? "",
        ]),
      );
    } else {
      rows.push([], ["Refund Summary", "Financial Refund Data", "REDACTED"]);
    }
  }
}

/**
 * Generates a formula-safe, structured CSV export directly from the verified persisted snapshot
 * while preserving role-based financial and KPI redaction.
 */
export async function exportPersistedReportCsv(
  db: DbClientLike,
  ctx: ServiceContext,
  rawReportId: string,
): Promise<{ filename: string; csvContent: string }> {
  const detail = await getPersistedMonthlyReportDetail(db, ctx, rawReportId);
  const rows: CsvCellValue[][] = [
    ["Report ID", detail.id],
    ["Period", detail.periodName],
    ["Report Type", detail.reportType],
    ["Version", `v${detail.versionNumber}`],
    ["Status", detail.reportStatus],
    ["Reporting Timezone", detail.reportingTimezone],
    ["Generated At", detail.generatedAt],
    ["Published At", detail.publishedAt ?? "Unpublished"],
    ...(detail.notes ? ([["Notes", detail.notes]] as CsvCellValue[][]) : []),
    [],
  ];

  appendStructuredReportRows(rows, detail.reportType, detail.periodName, detail.snapshotPayload);

  const csvContent = serializeCsvDocument(rows, { includeUtf8Bom: true });
  const filename = `doptortech-${detail.reportType.toLowerCase()}-${detail.periodStartDate.slice(0, 7)}-v${detail.versionNumber}.csv`;
  return { filename, csvContent };
}
