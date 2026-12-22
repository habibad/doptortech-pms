import "server-only";
import { NotFoundError } from "@/lib/errors";
import { isProfileTrackedLeadSource } from "@/modules/clients/validators/crm-lifecycle";
import { getReportingEnv } from "@/lib/env.server";
import {
  maybeScanHighPriorityReminders,
  maybeScanTimelineReminders,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { parseOrThrow } from "@/lib/validations";
import {
  findKpiFormulaVersions,
  findKpiResults,
  type DbClientLike,
} from "@/server/repositories";
import {
  assertCanReadReportScope,
  hasAnyPermission,
  PERMISSION_CODES,
  type ReportVisibilityCapabilities,
} from "@/server/security";
import type { ServiceContext } from "@/server/services/base-service";
import type {
  AgencyDashboardDto,
  CancellationReasonSummaryRow,
  CancellationRefundReportDto,
  EmployeePerformanceReportDto,
  ExecutiveOverviewReportDto,
  LeadSourcePerformanceRow,
  PeriodDeltaMetric,
  ProjectDeliveryReportDto,
  SalesCrmReportDto,
  ServicePerformanceRow,
} from "../types/report.types";
import {
  reportFilterQuerySchema,
  type ReportFilterQueryInput,
} from "../validators/report.validators";
import {
  enumerateRecentMonthKeys,
  formatMonthKeyInTimeZone,
  resolveReportingWindow,
  round2,
  safePercent,
  type ResolvedReportingWindow,
} from "./reporting-date";

function buildDeltaMetric(current: number, previous: number): PeriodDeltaMetric {
  const delta = current - previous;
  const deltaPercent = previous > 0 ? round2((delta / previous) * 100) : null;
  return { current, previous, delta, deltaPercent };
}

function inHalfOpen(date: Date | null | undefined, start: Date, nextStart: Date): boolean {
  if (!date) return false;
  const ms = date.getTime();
  return ms >= start.getTime() && ms < nextStart.getTime();
}

export async function resolveReportContextWindow(
  db: DbClientLike,
  filters: {
    month?: string;
    periodId?: string;
    timezone?: string;
    serviceId?: string;
    leadSourceId?: string;
    employeeId?: string;
    status?: string;
    trendMonths: number;
  },
): Promise<ResolvedReportingWindow> {
  const env = getReportingEnv();
  const tz = filters.timezone ?? env.reportingTimezone;

  if (filters.periodId) {
    const period = await db.reportingPeriod.findUnique({
      where: { id: filters.periodId },
      select: { id: true, periodName: true, startDate: true, endDate: true },
    });
    if (!period) {
      throw new NotFoundError("Reporting period not found.");
    }
    return resolveReportingWindow({
      startDate: period.startDate,
      endDate: period.endDate,
      periodName: period.periodName,
      reportingTimezone: tz,
      currency: env.defaultCurrency,
    });
  }

  return resolveReportingWindow({
    monthKey: filters.month,
    reportingTimezone: tz,
    currency: env.defaultCurrency,
  });
}

function isQualifiedStatus(status: string): boolean {
  return status !== "NEW" && status !== "ASSIGNED" && status !== "UNQUALIFIED";
}

function isWonDealStatus(status: string | null | undefined): boolean {
  return Boolean(status && status !== "LOST");
}

export async function computeExecutiveOverviewData(
  db: DbClientLike,
  ctx: ServiceContext,
  caps: ReportVisibilityCapabilities,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<ExecutiveOverviewReportDto> {
  const filters = parseOrThrow(reportFilterQuerySchema, rawFilters);
  const window = await resolveReportContextWindow(db, filters);
  const { startUtc, nextPeriodStartUtc, prevStartUtc, prevNextStartUtc, startDateOnly, nextPeriodStartDateOnly, prevStartDateOnly, prevNextStartDateOnly } =
    window;
  const now = new Date();
  const tz = window.dto.reportingTimezone;

  const queryFilter = {
    ...(filters.leadSourceId ? { leadSourceId: filters.leadSourceId } : {}),
    ...(filters.serviceId ? { services: { some: { serviceId: filters.serviceId } } } : {}),
  };

  const projectFilter = {
    ...(filters.serviceId ? { services: { some: { serviceId: filters.serviceId } } } : {}),
  };

  const [
    queriesReceivedWindow,
    prevQueriesReceivedCount,
    assignedQueriesCount,
    qualifiedQueriesCount,
    prevQualifiedQueriesCount,
    dealsInWindow,
    prevConfirmedDealsCount,
    projectsLaunchedCount,
    prevProjectsLaunchedCount,
    projectsDeliveredInWindow,
    prevProjectsDeliveredCount,
    activeProjectsCount,
    cancellationsInWindow,
    prevCancelledCount,
    overdueTasksCount,
    processedRefundsInWindow,
    services,
    leadSources,
    kpiResults,
    kpiFormulas,
    allWindowProjectsForService,
  ] = await Promise.all([
    db.clientQuery.findMany({
      where: {
        ...queryFilter,
        receivedAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
      select: {
        id: true,
        status: true,
        qualifiedAt: true,
        leadSourceId: true,
        services: { select: { serviceId: true } },
        deal: {
          select: {
            id: true,
            status: true,
            confirmedBudget: true,
            projects: { select: { id: true, status: true } },
          },
        },
      },
    }),
    db.clientQuery.count({
      where: {
        ...queryFilter,
        receivedAt: { gte: prevStartUtc, lt: prevNextStartUtc },
      },
    }),
    db.queryAssignment.count({
      where: {
        assignedAt: { gte: startUtc, lt: nextPeriodStartUtc },
        ...(filters.leadSourceId || filters.serviceId ? { query: queryFilter } : {}),
      },
    }),
    db.clientQuery.count({
      where: {
        ...queryFilter,
        qualifiedAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
    }),
    db.clientQuery.count({
      where: {
        ...queryFilter,
        qualifiedAt: { gte: prevStartUtc, lt: prevNextStartUtc },
      },
    }),
    db.deal.findMany({
      where: {
        ...(filters.leadSourceId || filters.serviceId ? { query: queryFilter } : {}),
        OR: [
          { status: { not: "LOST" }, confirmedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
          { status: "LOST", lostAt: { gte: startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      select: {
        id: true,
        status: true,
        confirmedBudget: true,
        query: {
          select: {
            leadSourceId: true,
            services: { select: { serviceId: true } },
          },
        },
      },
    }),
    db.deal.count({
      where: {
        status: { not: "LOST" },
        confirmedAt: { gte: prevStartUtc, lt: prevNextStartUtc },
        ...(filters.leadSourceId || filters.serviceId ? { query: queryFilter } : {}),
      },
    }),
    db.project.count({
      where: {
        ...projectFilter,
        launchDate: { gte: startDateOnly, lt: nextPeriodStartDateOnly },
      },
    }),
    db.project.count({
      where: {
        ...projectFilter,
        launchDate: { gte: prevStartDateOnly, lt: prevNextStartDateOnly },
      },
    }),
    db.project.findMany({
      where: {
        ...projectFilter,
        status: "DELIVERED",
        deliveredAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
      select: {
        id: true,
        launchDate: true,
        deadline: true,
        deliveredAt: true,
        services: { select: { serviceId: true } },
      },
    }),
    db.project.count({
      where: {
        ...projectFilter,
        status: "DELIVERED",
        deliveredAt: { gte: prevStartUtc, lt: prevNextStartUtc },
      },
    }),
    db.project.count({
      where: {
        ...projectFilter,
        status: { notIn: ["DELIVERED", "CANCELLED"] },
      },
    }),
    db.projectCancellation.findMany({
      where: {
        ...(filters.serviceId ? { project: projectFilter } : {}),
        OR: [
          { approvalStatus: "APPROVED", cancelledAt: { gte: startUtc, lt: nextPeriodStartUtc } },
          { approvalStatus: "APPROVED", approvedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      select: {
        id: true,
        reasonId: true,
        approvedRefundAmount: true,
        approvedAt: true,
        cancelledAt: true,
        reason: { select: { id: true, reasonCode: true, reasonName: true } },
      },
    }),
    db.project.count({
      where: {
        ...projectFilter,
        status: "CANCELLED",
        cancelledAt: { gte: prevStartUtc, lt: prevNextStartUtc },
      },
    }),
    db.task.count({
      where: {
        ...(filters.serviceId ? { project: projectFilter } : {}),
        parentTaskId: null,
        deadline: { lt: now },
        status: { code: { not: "APPROVED_COMPLETED" } },
        project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
      },
    }),
    db.refund.findMany({
      where: {
        status: "PROCESSED",
        processedAt: { gte: startUtc, lt: nextPeriodStartUtc },
        ...(filters.serviceId ? { cancellation: { project: projectFilter } } : {}),
      },
      select: { id: true, refundAmount: true },
    }),
    db.service.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.leadSource.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    findKpiResults(db, {
      ...(filters.periodId ? { periodId: filters.periodId } : {}),
      latestOnly: true,
    }),
    findKpiFormulaVersions(db),
    db.project.findMany({
      where: {
        ...projectFilter,
        OR: [
          { launchDate: { gte: startDateOnly, lt: nextPeriodStartDateOnly } },
          { status: "DELIVERED", deliveredAt: { gte: startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      select: {
        id: true,
        status: true,
        deadline: true,
        deliveredAt: true,
        services: { select: { serviceId: true } },
      },
    }),
  ]);

  const confirmedDeals = dealsInWindow.filter((d) => isWonDealStatus(d.status));
  const lostDeals = dealsInWindow.filter((d) => d.status === "LOST");
  const confirmedDealValue = round2(
    confirmedDeals.reduce((sum, d) => sum + Number(d.confirmedBudget.toString()), 0),
  );

  const deliveredDurationsDays = projectsDeliveredInWindow
    .filter((p) => p.deliveredAt !== null)
    .map((p) => {
      const startMs = new Date(`${p.launchDate.toISOString().slice(0, 10)}T00:00:00.000Z`).getTime();
      return Math.max(0, (p.deliveredAt!.getTime() - startMs) / 86_400_000);
    });
  const avgDeliveryDurationDays =
    deliveredDurationsDays.length > 0
      ? round2(deliveredDurationsDays.reduce((s, d) => s + d, 0) / deliveredDurationsDays.length)
      : null;

  const cancelledInPeriod = cancellationsInWindow.filter((c) =>
    inHalfOpen(c.cancelledAt, startUtc, nextPeriodStartUtc),
  ).length;
  const approvedRefundsRaw = round2(
    cancellationsInWindow
      .filter((c) => inHalfOpen(c.approvedAt ?? c.cancelledAt, startUtc, nextPeriodStartUtc))
      .reduce((s, c) => s + Number(c.approvedRefundAmount.toString()), 0),
  );
  const processedRefundsRaw = round2(
    processedRefundsInWindow.reduce((s, r) => s + Number(r.refundAmount.toString()), 0),
  );

  // Cohort tracking strictly anchored to queries received in [startUtc, nextPeriodStartUtc)
  const queriesInCohort = queriesReceivedWindow.length;
  const qualifiedFromCohort = queriesReceivedWindow.filter(
    (q) => q.qualifiedAt !== null || isQualifiedStatus(q.status),
  ).length;
  const wonFromCohort = queriesReceivedWindow.filter((q) => isWonDealStatus(q.deal?.status)).length;
  const launchedFromCohort = queriesReceivedWindow.filter(
    (q) => isWonDealStatus(q.deal?.status) && q.deal!.projects.length > 0,
  ).length;
  const deliveredFromCohort = queriesReceivedWindow.filter((q) =>
    q.deal?.projects.some((p) => p.status === "DELIVERED"),
  ).length;

  // Service performance aggregation
  const serviceRows: ServicePerformanceRow[] = services
    .map((svc) => {
      const cohortQueries = queriesReceivedWindow.filter((q) =>
        q.services.some((s) => s.serviceId === svc.id),
      );
      const cohortWon = cohortQueries.filter((q) => isWonDealStatus(q.deal?.status)).length;
      const opDeals = confirmedDeals.filter((d) =>
        d.query.services.some((s) => s.serviceId === svc.id),
      );
      const svcProjects = allWindowProjectsForService.filter((p) =>
        p.services.some((s) => s.serviceId === svc.id),
      );
      const deliveredSvc = projectsDeliveredInWindow.filter((p) =>
        p.services.some((s) => s.serviceId === svc.id),
      );
      const onTimeSvc = deliveredSvc.filter(
        (p) => p.deliveredAt && p.deliveredAt.getTime() <= p.deadline.getTime() + 86_399_999,
      ).length;

      return {
        serviceId: svc.id,
        serviceName: svc.name,
        queriesCount: cohortQueries.length,
        confirmedDealsCount: opDeals.length,
        confirmedBudget: round2(
          opDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0),
        ),
        projectsCount: svcProjects.length,
        deliveredProjectsCount: deliveredSvc.length,
        onTimeDeliveredCount: onTimeSvc,
        onTimeRatePercent: safePercent(onTimeSvc, deliveredSvc.length),
        cohortDealConversionPercent: safePercent(cohortWon, cohortQueries.length),
      };
    })
    .filter((r) => r.queriesCount > 0 || r.confirmedDealsCount > 0 || r.projectsCount > 0);

  // Lead source performance aggregation (operational vs cohort preserved)
  const leadSourceRows: LeadSourcePerformanceRow[] = leadSources
    .map((ls) => {
      const cohortQ = queriesReceivedWindow.filter((q) => q.leadSourceId === ls.id);
      const qualifiedQ = cohortQ.filter((q) => q.qualifiedAt !== null || isQualifiedStatus(q.status));
      const cohortWon = cohortQ.filter((q) => isWonDealStatus(q.deal?.status)).length;
      const opWon = confirmedDeals.filter((d) => d.query.leadSourceId === ls.id);

      return {
        leadSourceId: ls.id,
        leadSourceName: ls.name,
        queriesCount: cohortQ.length,
        qualifiedCount: qualifiedQ.length,
        confirmedDealsCount: opWon.length,
        confirmedBudget: round2(opWon.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0)),
        operationalConversionPercent: safePercent(opWon.length, cohortQ.length),
        cohortConversionPercent: safePercent(cohortWon, cohortQ.length),
      };
    })
    .filter((r) => r.queriesCount > 0 || r.confirmedDealsCount > 0);

  // Cancellation reasons aggregation
  const reasonMap = new Map<string, CancellationReasonSummaryRow>();
  for (const c of cancellationsInWindow) {
    const existing = reasonMap.get(c.reasonId);
    const refundAmt = Number(c.approvedRefundAmount.toString());
    if (existing) {
      existing.cancellationsCount += 1;
      if (caps.canViewFinancialRefunds && existing.approvedRefundAmount !== null) {
        existing.approvedRefundAmount = round2(existing.approvedRefundAmount + refundAmt);
      }
    } else {
      reasonMap.set(c.reasonId, {
        reasonId: c.reason.id,
        reasonCode: c.reason.reasonCode,
        reasonName: c.reason.reasonName,
        cancellationsCount: 1,
        approvedRefundAmount: caps.canViewFinancialRefunds ? round2(refundAmt) : null,
      });
    }
  }

  // Official Developer KPI overview from published snapshots matching period month or periodId
  const periodScopedKpis = filters.periodId
    ? kpiResults
    : kpiResults.filter((r) => {
        const startYm = r.period.startDate.toISOString().slice(0, 7);
        const endYm = r.period.endDate.toISOString().slice(0, 7);
        return window.dto.monthKey >= startYm && window.dto.monthKey <= endYm;
      });

  const publishedKpis = periodScopedKpis.filter((k) => k.resultStatus === "PUBLISHED");
  const draftKpis = periodScopedKpis.filter((k) => k.resultStatus === "CALCULATED");
  const insufficientKpis = periodScopedKpis.filter((k) => k.resultStatus === "INSUFFICIENT_DATA");
  const scoredPublished = publishedKpis.filter((k) => k.finalScore !== null);
  const averagePublishedScore =
    caps.canViewDeveloperKpis && scoredPublished.length > 0
      ? round2(
          scoredPublished.reduce((s, k) => s + Number(k.finalScore!.toString()), 0) /
            scoredPublished.length,
        )
      : null;

  const formulaGovernance = kpiFormulas.map((f) => {
    const primaryRole = f.metricDefinitions[0]?.role.code ?? "DEVELOPER";
    return {
      roleCode: primaryRole,
      versionName: f.versionName,
      status: f.status,
    };
  });

  // Ensure timezone string logged cleanly on metadata
  void ctx;
  void tz;

  return {
    reportType: "MONTHLY_EXECUTIVE",
    window: window.dto,
    capabilities: {
      canPublishReports: caps.canPublishReports,
      canViewDeveloperKpis: caps.canViewDeveloperKpis,
      canViewFinancialRefunds: caps.canViewFinancialRefunds,
      canViewSalesAnalytics: caps.canViewSalesAnalytics,
      canViewProjectAnalytics: caps.canViewProjectAnalytics,
    },
    operational: {
      totalQueriesReceived: queriesReceivedWindow.length,
      assignedQueries: assignedQueriesCount,
      qualifiedQueries: qualifiedQueriesCount,
      confirmedDeals: confirmedDeals.length,
      lostDeals: lostDeals.length,
      confirmedDealValue,
      projectsLaunched: projectsLaunchedCount,
      projectsDelivered: projectsDeliveredInWindow.length,
      activeProjects: activeProjectsCount,
      projectsCancelled: cancelledInPeriod,
      overdueTasksCount,
      avgDeliveryDurationDays,
      samePeriodDealConversionPercent: safePercent(confirmedDeals.length, queriesReceivedWindow.length),
      samePeriodQueryToLaunchRatioPercent: safePercent(projectsLaunchedCount, queriesReceivedWindow.length),
      approvedRefundAmount: caps.canViewFinancialRefunds ? approvedRefundsRaw : null,
      processedRefundAmount: caps.canViewFinancialRefunds ? processedRefundsRaw : null,
    },
    previousMonthComparison: {
      queriesReceived: buildDeltaMetric(queriesReceivedWindow.length, prevQueriesReceivedCount),
      qualifiedQueries: buildDeltaMetric(qualifiedQueriesCount, prevQualifiedQueriesCount),
      confirmedDeals: buildDeltaMetric(confirmedDeals.length, prevConfirmedDealsCount),
      projectsLaunched: buildDeltaMetric(projectsLaunchedCount, prevProjectsLaunchedCount),
      projectsDelivered: buildDeltaMetric(projectsDeliveredInWindow.length, prevProjectsDeliveredCount),
      projectsCancelled: buildDeltaMetric(cancelledInPeriod, prevCancelledCount),
    },
    cohortConversion: {
      cohortMonthLabel: window.dto.label,
      queriesInCohort,
      qualifiedFromCohort,
      wonFromCohort,
      launchedFromCohort,
      deliveredFromCohort,
      cohortQualificationRatePercent: safePercent(qualifiedFromCohort, queriesInCohort),
      cohortDealConversionPercent: safePercent(wonFromCohort, queriesInCohort),
      cohortLaunchRatePercent: safePercent(launchedFromCohort, queriesInCohort),
      cohortDeliveryRatePercent: safePercent(deliveredFromCohort, queriesInCohort),
    },
    kpiOverview: {
      redacted: !caps.canViewDeveloperKpis,
      publishedSnapshotsCount: publishedKpis.length,
      draftSnapshotsCount: draftKpis.length,
      insufficientDataCount: insufficientKpis.length,
      averagePublishedScore,
      formulaGovernance,
      publishedDevelopers: caps.canViewDeveloperKpis
        ? periodScopedKpis
            .filter((k) => k.resultStatus === "PUBLISHED" || k.resultStatus === "INSUFFICIENT_DATA")
            .map((k) => ({
              employeeId: k.employeeId,
              employeeName: k.employee.user.name,
              designation: k.employee.designation,
              periodName: k.period.periodName,
              finalScore: k.finalScore !== null ? Number(k.finalScore.toString()) : null,
              resultStatus: k.resultStatus,
              formulaVersionName: k.formulaVersion.versionName,
              calculationVersion: k.calculationVersion,
              publishedAt: k.publishedAt ? k.publishedAt.toISOString() : null,
            }))
        : [],
    },
    servicePerformance: serviceRows,
    leadSourcePerformance: leadSourceRows,
    cancellationReasons: Array.from(reasonMap.values()),
  };
}

export async function getExecutiveOverviewReport(
  db: DbClientLike,
  ctx: ServiceContext,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<ExecutiveOverviewReportDto> {
  const caps = await assertCanReadReportScope(db, ctx.actor, "MONTHLY_EXECUTIVE", {
    ipAddress: ctx.ipAddress,
  });
  return computeExecutiveOverviewData(db, ctx, caps, rawFilters);
}

export async function computeSalesCrmReportData(
  db: DbClientLike,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<SalesCrmReportDto> {
  const filters = parseOrThrow(reportFilterQuerySchema, rawFilters);
  const window = await resolveReportContextWindow(db, filters);
  const { startUtc, nextPeriodStartUtc } = window;
  const tz = window.dto.reportingTimezone;
  const trendMonths = enumerateRecentMonthKeys(window.dto.monthKey, filters.trendMonths);
  const trendStartWindow = resolveReportingWindow({
    monthKey: trendMonths[0],
    reportingTimezone: tz,
    currency: window.dto.currency,
  });

  const queryWhere = {
    ...(filters.leadSourceId ? { leadSourceId: filters.leadSourceId } : {}),
    ...(filters.serviceId ? { services: { some: { serviceId: filters.serviceId } } } : {}),
  };

  const [
    queriesInPeriod,
    assignedInPeriod,
    qualifiedInPeriodCount,
    unqualifiedInPeriodCount,
    proposalsInPeriod,
    dealsInPeriod,
    trendQueries,
    trendDeals,
    salesEmployees,
    salesManagersProjects,
    briefsVerifiedInPeriod,
    services,
    leadSources,
    interactionsInPeriod,
    activitiesInPeriod,
  ] = await Promise.all([
    db.clientQuery.findMany({
      where: { ...queryWhere, receivedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
      select: {
        id: true,
        queryCode: true,
        status: true,
        estimatedBudget: true,
        qualifiedAt: true,
        leadSourceId: true,
        sourceProfileName: true,
        services: { select: { serviceId: true } },
        deal: {
          select: {
            id: true,
            status: true,
            confirmedBudget: true,
            projects: { select: { id: true } },
          },
        },
      },
    }),
    db.queryAssignment.findMany({
      where: {
        assignedAt: { gte: startUtc, lt: nextPeriodStartUtc },
        ...(filters.leadSourceId || filters.serviceId ? { query: queryWhere } : {}),
      },
      select: { employeeId: true, queryId: true },
    }),
    db.clientQuery.count({
      where: { ...queryWhere, qualifiedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
    }),
    db.clientQuery.count({
      where: {
        ...queryWhere,
        status: "UNQUALIFIED",
        receivedAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
    }),
    db.proposal.findMany({
      where: {
        createdAt: { gte: startUtc, lt: nextPeriodStartUtc },
        ...(filters.leadSourceId || filters.serviceId ? { query: queryWhere } : {}),
      },
      select: {
        id: true,
        status: true,
        versionNumber: true,
        createdById: true,
      },
    }),
    db.deal.findMany({
      where: {
        ...(filters.leadSourceId || filters.serviceId ? { query: queryWhere } : {}),
        OR: [
          { status: { not: "LOST" }, confirmedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
          { status: "LOST", lostAt: { gte: startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      orderBy: [{ confirmedAt: "desc" }],
      select: {
        id: true,
        dealCode: true,
        status: true,
        confirmedBudget: true,
        currency: true,
        confirmedAt: true,
        lostAt: true,
        query: {
          select: {
            queryCode: true,
            leadSourceId: true,
            sourceProfileName: true,
            client: { select: { companyName: true } },
            services: { select: { serviceId: true } },
            assignments: {
              where: { endedAt: null },
              select: { employeeId: true },
            },
          },
        },
        projects: { select: { id: true } },
      },
    }),
    db.clientQuery.findMany({
      where: {
        ...queryWhere,
        receivedAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc },
      },
      select: { receivedAt: true, qualifiedAt: true },
    }),
    db.deal.findMany({
      where: {
        ...(filters.leadSourceId || filters.serviceId ? { query: queryWhere } : {}),
        OR: [
          { status: { not: "LOST" }, confirmedAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
          { status: "LOST", lostAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      select: { status: true, confirmedBudget: true, confirmedAt: true, lostAt: true },
    }),
    db.employee.findMany({
      where: {
        isActive: true,
        user: {
          userRoles: { some: { role: { code: { in: ["SALES_MEMBER", "SALES_MANAGER"] } } } },
        },
      },
      select: { id: true, user: { select: { name: true } } },
    }),
    db.projectAssignment.findMany({
      where: { assignmentRole: "SALES_MANAGER", endedAt: null },
      select: { employeeId: true, employee: { select: { user: { select: { name: true } } } } },
    }),
    db.project.findMany({
      where: { salesBriefVerifiedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
      select: { salesBriefVerifiedById: true },
    }),
    db.service.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.leadSource.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.clientInteraction.groupBy({
      by: ["handledById"],
      where: { occurredAt: { gte: startUtc, lt: nextPeriodStartUtc } },
      _count: { _all: true },
    }),
    db.queryActivity.groupBy({
      by: ["employeeId"],
      where: { activityAt: { gte: startUtc, lt: nextPeriodStartUtc } },
      _count: { _all: true },
    }),
  ]);

  const confirmedDeals = dealsInPeriod.filter((d) => isWonDealStatus(d.status));
  const lostDeals = dealsInPeriod.filter((d) => d.status === "LOST");
  const confirmedDealValue = round2(
    confirmedDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0),
  );
  const estimatedPipelineValue = round2(
    queriesInPeriod.reduce((s, q) => s + Number(q.estimatedBudget?.toString() ?? 0), 0),
  );
  const cohortWonCount = queriesInPeriod.filter((q) => isWonDealStatus(q.deal?.status)).length;

  const statusCounts = new Map<string, number>();
  for (const q of queriesInPeriod) {
    statusCounts.set(q.status, (statusCounts.get(q.status) ?? 0) + 1);
  }

  const interactionCountMap = new Map(interactionsInPeriod.map((r) => [r.handledById, r._count._all]));
  const activityCountMap = new Map(activitiesInPeriod.map((r) => [r.employeeId, r._count._all]));

  const bySalesMember = salesEmployees.map((emp) => {
    const assignedQ = new Set(assignedInPeriod.filter((a) => a.employeeId === emp.id).map((a) => a.queryId));
    const proposalsCnt = proposalsInPeriod.filter((p) => p.createdById === emp.id).length;
    const empDeals = confirmedDeals.filter((d) =>
      d.query.assignments.some((a) => a.employeeId === emp.id),
    );
    return {
      employeeId: emp.id,
      employeeName: emp.user.name,
      assignedQueriesCount: assignedQ.size,
      activitiesLoggedCount: activityCountMap.get(emp.id) ?? 0,
      clientInteractionsCount: interactionCountMap.get(emp.id) ?? 0,
      proposalsCreatedCount: proposalsCnt,
      confirmedDealsCount: empDeals.length,
      confirmedDealValue: round2(empDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0)),
    };
  });

  const smMap = new Map<string, { employeeId: string; employeeName: string; managedProjectsCount: number; verifiedBriefsCount: number }>();
  for (const pa of salesManagersProjects) {
    const existing = smMap.get(pa.employeeId);
    if (existing) {
      existing.managedProjectsCount += 1;
    } else {
      smMap.set(pa.employeeId, {
        employeeId: pa.employeeId,
        employeeName: pa.employee.user.name,
        managedProjectsCount: 1,
        verifiedBriefsCount: briefsVerifiedInPeriod.filter(
          (b) => b.salesBriefVerifiedById === pa.employeeId,
        ).length,
      });
    }
  }

  const trendMap = new Map(
    trendMonths.map((mk) => [
      mk,
      { monthKey: mk, queriesReceived: 0, qualifiedQueries: 0, confirmedDeals: 0, lostDeals: 0, confirmedBudget: 0 },
    ]),
  );
  for (const q of trendQueries) {
    const mk = formatMonthKeyInTimeZone(q.receivedAt, tz);
    const row = trendMap.get(mk);
    if (row) row.queriesReceived += 1;
    if (q.qualifiedAt) {
      const qmk = formatMonthKeyInTimeZone(q.qualifiedAt, tz);
      const qRow = trendMap.get(qmk);
      if (qRow) qRow.qualifiedQueries += 1;
    }
  }
  for (const d of trendDeals) {
    const eventAt = isWonDealStatus(d.status) ? d.confirmedAt : d.lostAt;
    if (!eventAt) continue;
    const mk = formatMonthKeyInTimeZone(eventAt, tz);
    const row = trendMap.get(mk);
    if (!row) continue;
    if (isWonDealStatus(d.status)) {
      row.confirmedDeals += 1;
      row.confirmedBudget = round2(row.confirmedBudget + Number(d.confirmedBudget.toString()));
    } else {
      row.lostDeals += 1;
    }
  }

  return {
    reportType: "SALES_CRM",
    window: window.dto,
    summary: {
      totalQueriesReceived: queriesInPeriod.length,
      assignedQueriesInPeriod: assignedInPeriod.length,
      qualifiedQueriesInPeriod: qualifiedInPeriodCount,
      unqualifiedQueriesInPeriod: unqualifiedInPeriodCount,
      proposalsCreated: proposalsInPeriod.length,
      proposalVersionsCount: proposalsInPeriod.filter((p) => p.versionNumber > 1).length,
      proposalsAccepted: proposalsInPeriod.filter((p) => p.status === "ACCEPTED").length,
      confirmedDeals: confirmedDeals.length,
      lostDeals: lostDeals.length,
      confirmedDealValue,
      estimatedPipelineValue,
      operationalConversionPercent: safePercent(confirmedDeals.length, queriesInPeriod.length),
      cohortConversionPercent: safePercent(cohortWonCount, queriesInPeriod.length),
      cohortQueriesCount: queriesInPeriod.length,
      cohortWonCount,
    },
    byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    byLeadSource: leadSources
      .map((ls) => {
        const cohortQ = queriesInPeriod.filter((q) => q.leadSourceId === ls.id);
        const qualifiedQ = cohortQ.filter((q) => q.qualifiedAt !== null || isQualifiedStatus(q.status));
        const cohortWon = cohortQ.filter((q) => isWonDealStatus(q.deal?.status)).length;
        const opDeals = confirmedDeals.filter((d) => d.query.leadSourceId === ls.id);
        return {
          leadSourceId: ls.id,
          leadSourceName: ls.name,
          queriesCount: cohortQ.length,
          qualifiedCount: qualifiedQ.length,
          confirmedDealsCount: opDeals.length,
          projectsLaunchedCount: opDeals.filter((d) => d.projects.length > 0).length,
          confirmedBudget: round2(opDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0)),
          operationalConversionPercent: safePercent(opDeals.length, cohortQ.length),
          cohortConversionPercent: safePercent(cohortWon, cohortQ.length),
        };
      })
      .filter((r) => r.queriesCount > 0 || r.confirmedDealsCount > 0),
    byLeadSourceProfile: (() => {
      const leadSourceNameMap = new Map(leadSources.map((ls) => [ls.id, ls.name]));
      const buckets = new Map<
        string,
        {
          leadSourceId: string;
          leadSourceName: string;
          profileName: string;
          queriesCount: number;
          qualifiedCount: number;
          cohortWonCount: number;
          confirmedDealsCount: number;
          projectsLaunchedCount: number;
          confirmedBudget: number;
        }
      >();

      const ensureBucket = (leadSourceId: string, rawProfile: string | null) => {
        const sourceName = leadSourceNameMap.get(leadSourceId) ?? "Unknown";
        const trimmed = rawProfile?.trim() ?? "";
        if (!trimmed && !isProfileTrackedLeadSource(sourceName)) {
          return null;
        }
        const profileName = trimmed || "Unspecified Profile";
        const key = `${leadSourceId}:${profileName.toLowerCase()}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            leadSourceId,
            leadSourceName: sourceName,
            profileName,
            queriesCount: 0,
            qualifiedCount: 0,
            cohortWonCount: 0,
            confirmedDealsCount: 0,
            projectsLaunchedCount: 0,
            confirmedBudget: 0,
          };
          buckets.set(key, bucket);
        }
        return bucket;
      };

      for (const q of queriesInPeriod) {
        const bucket = ensureBucket(q.leadSourceId, q.sourceProfileName);
        if (!bucket) continue;
        bucket.queriesCount += 1;
        if (q.qualifiedAt !== null || isQualifiedStatus(q.status)) {
          bucket.qualifiedCount += 1;
        }
        if (isWonDealStatus(q.deal?.status)) {
          bucket.cohortWonCount += 1;
        }
      }

      for (const d of confirmedDeals) {
        const bucket = ensureBucket(d.query.leadSourceId, d.query.sourceProfileName);
        if (!bucket) continue;
        bucket.confirmedDealsCount += 1;
        bucket.confirmedBudget = round2(
          bucket.confirmedBudget + Number(d.confirmedBudget.toString()),
        );
        if (d.projects.length > 0) {
          bucket.projectsLaunchedCount += d.projects.length;
        }
      }

      return Array.from(buckets.values())
        .map((b) => ({
          leadSourceId: b.leadSourceId,
          leadSourceName: b.leadSourceName,
          profileName: b.profileName,
          queriesCount: b.queriesCount,
          qualifiedCount: b.qualifiedCount,
          confirmedDealsCount: b.confirmedDealsCount,
          projectsLaunchedCount: b.projectsLaunchedCount,
          confirmedBudget: b.confirmedBudget,
          operationalConversionPercent: safePercent(b.confirmedDealsCount, b.queriesCount),
          cohortConversionPercent: safePercent(b.cohortWonCount, b.queriesCount),
        }))
        .sort(
          (a, b) =>
            b.confirmedDealsCount - a.confirmedDealsCount ||
            b.queriesCount - a.queriesCount ||
            a.profileName.localeCompare(b.profileName),
        );
    })(),
    byService: services
      .map((svc) => {
        const cohortQ = queriesInPeriod.filter((q) => q.services.some((s) => s.serviceId === svc.id));
        const cohortWon = cohortQ.filter((q) => isWonDealStatus(q.deal?.status)).length;
        const opDeals = confirmedDeals.filter((d) => d.query.services.some((s) => s.serviceId === svc.id));
        return {
          serviceId: svc.id,
          serviceName: svc.name,
          queriesCount: cohortQ.length,
          confirmedDealsCount: opDeals.length,
          confirmedBudget: round2(opDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0)),
          projectsCount: 0,
          deliveredProjectsCount: 0,
          onTimeDeliveredCount: 0,
          onTimeRatePercent: null,
          cohortDealConversionPercent: safePercent(cohortWon, cohortQ.length),
        };
      })
      .filter((r) => r.queriesCount > 0 || r.confirmedDealsCount > 0),
    bySalesMember,
    bySalesManager: Array.from(smMap.values()),
    monthlyTrends: Array.from(trendMap.values()),
    recentDeals: dealsInPeriod.slice(0, 20).map((d) => ({
      id: d.id,
      dealCode: d.dealCode,
      queryCode: d.query.queryCode,
      clientName: d.query.client.companyName,
      status: d.status,
      confirmedBudget: Number(d.confirmedBudget.toString()),
      currency: d.currency,
      eventAt: (isWonDealStatus(d.status) ? d.confirmedAt : d.lostAt ?? d.confirmedAt).toISOString(),
    })),
  };
}

export async function getSalesCrmReport(
  db: DbClientLike,
  ctx: ServiceContext,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<SalesCrmReportDto> {
  await assertCanReadReportScope(db, ctx.actor, "SALES_CRM", { ipAddress: ctx.ipAddress });
  return computeSalesCrmReportData(db, rawFilters);
}

export async function computeProjectDeliveryReportData(
  db: DbClientLike,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<ProjectDeliveryReportDto> {
  const filters = parseOrThrow(reportFilterQuerySchema, rawFilters);
  const window = await resolveReportContextWindow(db, filters);
  const {
    startUtc,
    nextPeriodStartUtc,
    startDateOnly,
    nextPeriodStartDateOnly,
  } = window;
  const tz = window.dto.reportingTimezone;
  const now = new Date();
  const trendMonths = enumerateRecentMonthKeys(window.dto.monthKey, filters.trendMonths);
  const trendStartWindow = resolveReportingWindow({
    monthKey: trendMonths[0],
    reportingTimezone: tz,
    currency: window.dto.currency,
  });

  const projectWhere = {
    ...(filters.serviceId ? { services: { some: { serviceId: filters.serviceId } } } : {}),
  };

  const [
    allProjects,
    tasksCreatedCount,
    tasksCompletedCount,
    overdueTasks,
    taskDistributionRaw,
    deliverablesInWindow,
    scopeChangesInWindow,
    services,
    developerEmployees,
    trendDeliverables,
  ] = await Promise.all([
    db.project.findMany({
      where: projectWhere,
      orderBy: [{ deadline: "asc" }],
      select: {
        id: true,
        projectCode: true,
        title: true,
        status: true,
        progressPercent: true,
        launchDate: true,
        deadline: true,
        deliveredAt: true,
        cancelledAt: true,
        updatedAt: true,
        budget: true,
        client: { select: { companyName: true } },
        cancellations: {
          where: { approvalStatus: "APPROVED" },
          orderBy: [{ approvedAt: "desc" }],
          take: 1,
          select: { cancelledAt: true, approvedAt: true },
        },
        deal: {
          select: {
            query: {
              select: {
                leadSourceId: true,
                sourceProfileName: true,
                leadSource: { select: { name: true } },
              },
            },
          },
        },
        services: { select: { serviceId: true } },
        assignments: {
          where: { endedAt: null },
          select: {
            assignmentRole: true,
            employeeId: true,
            employee: { select: { user: { select: { name: true } } } },
          },
        },
        tasks: {
          where: { parentTaskId: null },
          select: { id: true, status: { select: { code: true } } },
        },
      },
    }),
    db.task.count({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        createdAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
    }),
    db.task.count({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        parentTaskId: null,
        status: { code: "APPROVED_COMPLETED" },
        completedAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
    }),
    db.task.findMany({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        parentTaskId: null,
        deadline: { lt: now },
        status: { code: { not: "APPROVED_COMPLETED" } },
        project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
      },
      select: {
        id: true,
        assignments: { where: { endedAt: null }, select: { employeeId: true } },
      },
    }),
    db.task.groupBy({
      by: ["statusId"],
      where: filters.serviceId ? { project: projectWhere } : undefined,
      _count: { id: true },
    }),
    db.deliverable.findMany({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        OR: [
          { submittedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
          { approvedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
        ],
      },
      select: { id: true, status: true, submittedById: true, submittedAt: true, approvedAt: true },
    }),
    db.scopeChangeRequest.findMany({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        requestedAt: { gte: startUtc, lt: nextPeriodStartUtc },
      },
      select: { id: true, status: true },
    }),
    db.service.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.employee.findMany({
      where: {
        isActive: true,
        user: { userRoles: { some: { role: { code: "DEVELOPER" } } } },
      },
      select: {
        id: true,
        user: { select: { name: true } },
        projectAssignments: {
          where: { endedAt: null },
          select: { projectId: true },
        },
        taskAssignments: {
          where: { endedAt: null, task: { parentTaskId: null } },
          select: {
            task: { select: { id: true, status: { select: { code: true } } } },
          },
        },
      },
    }),
    db.deliverable.findMany({
      where: {
        ...(filters.serviceId ? { project: projectWhere } : {}),
        submittedAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc },
      },
      select: { submittedAt: true, approvedAt: true, status: true },
    }),
  ]);

  const taskStatuses = await db.taskStatus.findMany({
    select: { id: true, code: true, name: true },
    orderBy: { displayOrder: "asc" },
  });
  const taskStatusLookup = new Map(taskStatuses.map((s) => [s.id, s]));

  const launchedInPeriod = allProjects.filter(
    (p) =>
      p.launchDate.getTime() >= startDateOnly.getTime() &&
      p.launchDate.getTime() < nextPeriodStartDateOnly.getTime(),
  );
  const deliveredInPeriod = allProjects.filter(
    (p) => p.status === "DELIVERED" && inHalfOpen(p.deliveredAt, startUtc, nextPeriodStartUtc),
  );
  const resolveProjectCancelledAt = (p: (typeof allProjects)[number]): Date | null => {
    if (p.status !== "CANCELLED") return null;
    return p.cancelledAt ?? p.cancellations[0]?.cancelledAt ?? p.cancellations[0]?.approvedAt ?? p.updatedAt;
  };

  const cancelledInPeriod = allProjects.filter(
    (p) => p.status === "CANCELLED" && inHalfOpen(resolveProjectCancelledAt(p), startUtc, nextPeriodStartUtc),
  );
  const activeProjects = allProjects.filter(
    (p) => p.status !== "DELIVERED" && p.status !== "CANCELLED",
  );

  // Explicit verification rule: 100% tasks completed does NOT classify a project as DELIVERED
  const taskCompletedPendingDeliveryCount = activeProjects.filter(
    (p) => p.tasks.length > 0 && p.tasks.every((t) => t.status.code === "APPROVED_COMPLETED"),
  ).length;

  const avgWeightedProgressPercent =
    allProjects.length > 0
      ? round2(
          allProjects.reduce((s, p) => s + Number(p.progressPercent.toString()), 0) /
            allProjects.length,
        )
      : null;

  const deliveryDays = deliveredInPeriod
    .filter((p) => p.deliveredAt !== null)
    .map((p) =>
      Math.max(
        0,
        (p.deliveredAt!.getTime() -
          new Date(`${p.launchDate.toISOString().slice(0, 10)}T00:00:00.000Z`).getTime()) /
          86_400_000,
      ),
    );
  const avgDeliveryDurationDays =
    deliveryDays.length > 0
      ? round2(deliveryDays.reduce((s, d) => s + d, 0) / deliveryDays.length)
      : null;

  const statusDistMap = new Map<string, number>();
  for (const p of allProjects) {
    statusDistMap.set(p.status, (statusDistMap.get(p.status) ?? 0) + 1);
  }

  const pmMap = new Map<
    string,
    { employeeId: string; employeeName: string; totalProjects: number; activeProjects: number; deliveredProjects: number; sumProg: number }
  >();
  const smMap = new Map<
    string,
    { employeeId: string; employeeName: string; totalProjects: number; deliveredProjects: number }
  >();

  for (const p of allProjects) {
    const pm = p.assignments.find((a) => a.assignmentRole === "PROJECT_MANAGER");
    if (pm) {
      const curr = pmMap.get(pm.employeeId) ?? {
        employeeId: pm.employeeId,
        employeeName: pm.employee.user.name,
        totalProjects: 0,
        activeProjects: 0,
        deliveredProjects: 0,
        sumProg: 0,
      };
      curr.totalProjects += 1;
      if (p.status === "DELIVERED") curr.deliveredProjects += 1;
      else if (p.status !== "CANCELLED") curr.activeProjects += 1;
      curr.sumProg += Number(p.progressPercent.toString());
      pmMap.set(pm.employeeId, curr);
    }
    const sm = p.assignments.find((a) => a.assignmentRole === "SALES_MANAGER");
    if (sm) {
      const curr = smMap.get(sm.employeeId) ?? {
        employeeId: sm.employeeId,
        employeeName: sm.employee.user.name,
        totalProjects: 0,
        deliveredProjects: 0,
      };
      curr.totalProjects += 1;
      if (p.status === "DELIVERED") curr.deliveredProjects += 1;
      smMap.set(sm.employeeId, curr);
    }
  }

  const byDeveloper = developerEmployees.map((dev) => {
    const overdueCount = overdueTasks.filter((t) =>
      t.assignments.some((a) => a.employeeId === dev.id),
    ).length;
    const approvedDeliverablesCount = deliverablesInWindow.filter(
      (d) => d.submittedById === dev.id && d.status === "APPROVED",
    ).length;

    return {
      employeeId: dev.id,
      employeeName: dev.user.name,
      assignedProjects: new Set(dev.projectAssignments.map((pa) => pa.projectId)).size,
      assignedLeafTasks: dev.taskAssignments.length,
      approvedCompletedTasks: dev.taskAssignments.filter(
        (ta) => ta.task.status.code === "APPROVED_COMPLETED",
      ).length,
      overdueTasks: overdueCount,
      approvedDeliverables: approvedDeliverablesCount,
    };
  });

  const trendMap = new Map(
    trendMonths.map((mk) => [
      mk,
      {
        monthKey: mk,
        launchedCount: 0,
        deliveredCount: 0,
        cancelledCount: 0,
        deliverablesSubmittedCount: 0,
        deliverablesApprovedCount: 0,
      },
    ]),
  );

  for (const p of allProjects) {
    const lmk = p.launchDate.toISOString().slice(0, 7);
    const lRow = trendMap.get(lmk);
    if (lRow) lRow.launchedCount += 1;
    if (p.status === "DELIVERED" && p.deliveredAt) {
      const dmk = formatMonthKeyInTimeZone(p.deliveredAt, tz);
      const dRow = trendMap.get(dmk);
      if (dRow) dRow.deliveredCount += 1;
    }
    const effectiveCancelledAt = resolveProjectCancelledAt(p);
    if (p.status === "CANCELLED" && effectiveCancelledAt) {
      const cmk = formatMonthKeyInTimeZone(effectiveCancelledAt, tz);
      const cRow = trendMap.get(cmk);
      if (cRow) cRow.cancelledCount += 1;
    }
  }
  for (const d of trendDeliverables) {
    const smk = formatMonthKeyInTimeZone(d.submittedAt, tz);
    const sRow = trendMap.get(smk);
    if (sRow) sRow.deliverablesSubmittedCount += 1;
    if (d.status === "APPROVED" && d.approvedAt) {
      const amk = formatMonthKeyInTimeZone(d.approvedAt, tz);
      const aRow = trendMap.get(amk);
      if (aRow) aRow.deliverablesApprovedCount += 1;
    }
  }

  const byLeadSourceMap = new Map<
    string,
    {
      leadSourceId: string;
      leadSourceName: string;
      totalProjects: number;
      launchedInPeriod: number;
      activeProjects: number;
      deliveredProjects: number;
      totalBudget: number;
    }
  >();
  const byLeadSourceProfileMap = new Map<
    string,
    {
      leadSourceId: string;
      leadSourceName: string;
      profileName: string;
      totalProjects: number;
      launchedInPeriod: number;
      activeProjects: number;
      deliveredProjects: number;
      totalBudget: number;
    }
  >();

  for (const p of allProjects) {
    const q = p.deal?.query;
    if (!q) continue;
    const isLaunchedInPeriod =
      p.launchDate.getTime() >= startDateOnly.getTime() &&
      p.launchDate.getTime() < nextPeriodStartDateOnly.getTime();
    const isActive = p.status !== "DELIVERED" && p.status !== "CANCELLED";
    const isDelivered = p.status === "DELIVERED";
    const budgetNum = Number(p.budget.toString());

    const srcEntry = byLeadSourceMap.get(q.leadSourceId) ?? {
      leadSourceId: q.leadSourceId,
      leadSourceName: q.leadSource.name,
      totalProjects: 0,
      launchedInPeriod: 0,
      activeProjects: 0,
      deliveredProjects: 0,
      totalBudget: 0,
    };
    srcEntry.totalProjects += 1;
    if (isLaunchedInPeriod) srcEntry.launchedInPeriod += 1;
    if (isActive) srcEntry.activeProjects += 1;
    if (isDelivered) srcEntry.deliveredProjects += 1;
    srcEntry.totalBudget = round2(srcEntry.totalBudget + budgetNum);
    byLeadSourceMap.set(q.leadSourceId, srcEntry);

    const trimmedProfile = q.sourceProfileName?.trim() ?? "";
    if (trimmedProfile || isProfileTrackedLeadSource(q.leadSource.name)) {
      const profileName = trimmedProfile || "Unspecified Profile";
      const profileKey = `${q.leadSourceId}:${profileName.toLowerCase()}`;
      const profEntry = byLeadSourceProfileMap.get(profileKey) ?? {
        leadSourceId: q.leadSourceId,
        leadSourceName: q.leadSource.name,
        profileName,
        totalProjects: 0,
        launchedInPeriod: 0,
        activeProjects: 0,
        deliveredProjects: 0,
        totalBudget: 0,
      };
      profEntry.totalProjects += 1;
      if (isLaunchedInPeriod) profEntry.launchedInPeriod += 1;
      if (isActive) profEntry.activeProjects += 1;
      if (isDelivered) profEntry.deliveredProjects += 1;
      profEntry.totalBudget = round2(profEntry.totalBudget + budgetNum);
      byLeadSourceProfileMap.set(profileKey, profEntry);
    }
  }

  return {
    reportType: "PROJECT_DELIVERY",
    window: window.dto,
    summary: {
      totalPortfolioProjects: allProjects.length,
      projectsLaunchedInPeriod: launchedInPeriod.length,
      projectsDeliveredInPeriod: deliveredInPeriod.length,
      projectsCancelledInPeriod: cancelledInPeriod.length,
      activeProjectsCount: activeProjects.length,
      taskCompletedPendingDeliveryCount,
      avgWeightedProgressPercent,
      avgDeliveryDurationDays,
      overdueTasksCount: overdueTasks.length,
      totalTasksCreatedInPeriod: tasksCreatedCount,
      approvedCompletedTasksInPeriod: tasksCompletedCount,
      deliverablesSubmittedInPeriod: deliverablesInWindow.filter((d) =>
        inHalfOpen(d.submittedAt, startUtc, nextPeriodStartUtc),
      ).length,
      deliverablesApprovedInPeriod: deliverablesInWindow.filter(
        (d) => d.status === "APPROVED" && inHalfOpen(d.approvedAt, startUtc, nextPeriodStartUtc),
      ).length,
      deliverablesRevisionInPeriod: deliverablesInWindow.filter(
        (d) => d.status === "REVISION_REQUIRED",
      ).length,
      scopeChangesRequestedInPeriod: scopeChangesInWindow.length,
      scopeChangesApprovedInPeriod: scopeChangesInWindow.filter((s) => s.status === "APPROVED")
        .length,
    },
    byStatus: Array.from(statusDistMap.entries()).map(([status, count]) => ({
      status: status as ProjectDeliveryReportDto["byStatus"][number]["status"],
      count,
    })),
    byLeadSource: Array.from(byLeadSourceMap.values()).sort(
      (a, b) => b.totalProjects - a.totalProjects || a.leadSourceName.localeCompare(b.leadSourceName),
    ),
    byLeadSourceProfile: Array.from(byLeadSourceProfileMap.values()).sort(
      (a, b) => b.totalProjects - a.totalProjects || a.profileName.localeCompare(b.profileName),
    ),
    byService: services
      .map((svc) => {
        const svcProjs = allProjects.filter((p) => p.services.some((s) => s.serviceId === svc.id));
        const svcDelivered = svcProjs.filter((p) => p.status === "DELIVERED");
        const onTime = svcDelivered.filter(
          (p) => p.deliveredAt && p.deliveredAt.getTime() <= p.deadline.getTime() + 86_399_999,
        ).length;
        return {
          serviceId: svc.id,
          serviceName: svc.name,
          queriesCount: 0,
          confirmedDealsCount: 0,
          confirmedBudget: 0,
          projectsCount: svcProjs.length,
          deliveredProjectsCount: svcDelivered.length,
          onTimeDeliveredCount: onTime,
          onTimeRatePercent: safePercent(onTime, svcDelivered.length),
          cohortDealConversionPercent: null,
        };
      })
      .filter((r) => r.projectsCount > 0),
    byProjectManager: Array.from(pmMap.values()).map((r) => ({
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      totalProjects: r.totalProjects,
      activeProjects: r.activeProjects,
      deliveredProjects: r.deliveredProjects,
      avgProgressPercent: r.totalProjects > 0 ? round2(r.sumProg / r.totalProjects) : null,
    })),
    bySalesManager: Array.from(smMap.values()),
    byDeveloper,
    taskStatusDistribution: taskDistributionRaw.map((row) => {
      const st = taskStatusLookup.get(row.statusId);
      return {
        statusCode: st?.code ?? "UNKNOWN",
        statusName: st?.name ?? "Unknown",
        count: row._count.id,
      };
    }),
    monthlyTrends: Array.from(trendMap.values()),
    portfolioProjects: allProjects.map((p) => {
      const pm = p.assignments.find((a) => a.assignmentRole === "PROJECT_MANAGER");
      const isOverdue =
        p.status !== "DELIVERED" &&
        p.status !== "CANCELLED" &&
        p.deadline.getTime() < now.getTime();
      return {
        id: p.id,
        projectCode: p.projectCode,
        title: p.title,
        clientName: p.client.companyName,
        projectManagerName: pm?.employee.user.name ?? "Unassigned",
        status: p.status,
        weightedProgressPercent: Number(p.progressPercent.toString()),
        deadline: p.deadline.toISOString().slice(0, 10),
        launchDate: p.launchDate.toISOString().slice(0, 10),
        deliveredAt: p.deliveredAt ? p.deliveredAt.toISOString() : null,
        isOverdue,
        leadSourceName: p.deal?.query?.leadSource?.name ?? null,
        sourceProfileName: p.deal?.query?.sourceProfileName ?? null,
      };
    }),
  };
}

export async function getProjectDeliveryReport(
  db: DbClientLike,
  ctx: ServiceContext,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<ProjectDeliveryReportDto> {
  await assertCanReadReportScope(db, ctx.actor, "PROJECT_DELIVERY", { ipAddress: ctx.ipAddress });
  return computeProjectDeliveryReportData(db, rawFilters);
}

export async function computeEmployeePerformanceReportData(
  db: DbClientLike,
  caps: ReportVisibilityCapabilities,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<EmployeePerformanceReportDto> {
  const filters = parseOrThrow(reportFilterQuerySchema, rawFilters);
  const window = await resolveReportContextWindow(db, filters);
  const { startUtc, nextPeriodStartUtc } = window;

  const [formulas, kpiResults, salesEmployees, queryAssigns, confirmedDeals, interactions, handovers] =
    await Promise.all([
      findKpiFormulaVersions(db),
      caps.canViewDeveloperKpis
        ? findKpiResults(db, {
            ...(filters.periodId ? { periodId: filters.periodId } : {}),
            ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
            latestOnly: true,
          })
        : Promise.resolve([]),
      caps.canViewSalesWorkload
        ? db.employee.findMany({
            where: {
              isActive: true,
              ...(filters.employeeId ? { id: filters.employeeId } : {}),
              user: { userRoles: { some: { role: { code: { in: ["SALES_MEMBER", "SALES_MANAGER"] } } } } },
            },
            select: { id: true, designation: true, user: { select: { name: true } } },
          })
        : Promise.resolve([]),
      caps.canViewSalesWorkload
        ? db.queryAssignment.findMany({
            where: { assignedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
            select: { employeeId: true, queryId: true },
          })
        : Promise.resolve([]),
      caps.canViewSalesWorkload
        ? db.deal.findMany({
            where: {
              status: { not: "LOST" },
              confirmedAt: { gte: startUtc, lt: nextPeriodStartUtc },
            },
            select: {
              confirmedBudget: true,
              query: { select: { assignments: { where: { endedAt: null }, select: { employeeId: true } } } },
            },
          })
        : Promise.resolve([]),
      caps.canViewSalesWorkload
        ? db.clientInteraction.groupBy({
            by: ["handledById"],
            where: { occurredAt: { gte: startUtc, lt: nextPeriodStartUtc } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      caps.canViewSalesWorkload
        ? db.salesHandoverNote.groupBy({
            by: ["outgoingEmployeeId"],
            where: { submittedAt: { gte: startUtc, lt: nextPeriodStartUtc } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

  const devFormula = formulas.find(
    (f) => f.status === "ACTIVE" && f.metricDefinitions.some((m) => m.role.code === "DEVELOPER"),
  );
  const unconfigured = formulas
    .filter((f) => f.status !== "ACTIVE")
    .map((f) => ({
      roleCode: f.metricDefinitions[0]?.role.code ?? "PROJECT_MANAGER",
      versionName: f.versionName,
      status: f.status,
    }));

  // Use published KPI snapshots (plus explicit INSUFFICIENT_DATA published/latest records)
  const officialKpis = kpiResults.filter((k) => {
    if (k.resultStatus !== "PUBLISHED" && k.resultStatus !== "INSUFFICIENT_DATA") {
      return false;
    }
    if (filters.periodId) return true;
    const startYm = k.period.startDate.toISOString().slice(0, 7);
    const endYm = k.period.endDate.toISOString().slice(0, 7);
    return window.dto.monthKey >= startYm && window.dto.monthKey <= endYm;
  });

  const intMap = new Map(interactions.map((i) => [i.handledById, i._count._all]));
  const hndMap = new Map(handovers.map((h) => [h.outgoingEmployeeId, h._count._all]));

  return {
    reportType: "EMPLOYEE_PERFORMANCE",
    window: window.dto,
    canViewDeveloperKpis: caps.canViewDeveloperKpis,
    canViewSalesWorkload: caps.canViewSalesWorkload,
    approvedDeveloperFormula: {
      versionName: devFormula?.versionName ?? "Developer Approved KPI Formula",
      versionNumber: devFormula?.versionNumber ?? 1,
      status: devFormula?.status ?? "ACTIVE",
      metrics: (devFormula?.metricDefinitions ?? []).map((m) => ({
        metricCode: m.metricCode,
        metricName: m.metricName,
        weight: m.weight !== null ? Number(m.weight.toString()) : null,
      })),
    },
    unconfiguredRoleFormulas: unconfigured,
    developerKpis: caps.canViewDeveloperKpis
      ? officialKpis.map((k) => ({
          snapshotId: k.id,
          employeeId: k.employeeId,
          employeeName: k.employee.user.name,
          designation: k.employee.designation,
          departmentName: k.employee.department.name,
          periodId: k.periodId,
          periodName: k.period.periodName,
          formulaVersionName: k.formulaVersion.versionName,
          calculationVersion: k.calculationVersion,
          resultStatus: k.resultStatus,
          finalScore: k.finalScore !== null ? Number(k.finalScore.toString()) : null,
          publishedAt: k.publishedAt ? k.publishedAt.toISOString() : null,
          metrics: k.metricResults.map((mr) => ({
            metricCode: mr.metricDefinition.metricCode,
            metricName: mr.metricDefinition.metricName,
            normalizedScore: Number(mr.normalizedScore.toString()),
            weightSnapshot: mr.weightSnapshot !== null ? Number(mr.weightSnapshot.toString()) : null,
            weightedScore: mr.weightedScore !== null ? Number(mr.weightedScore.toString()) : null,
          })),
        }))
      : [],
    salesWorkload: caps.canViewSalesWorkload
      ? salesEmployees.map((emp) => {
          const empDeals = confirmedDeals.filter((d) =>
            d.query.assignments.some((a) => a.employeeId === emp.id),
          );
          return {
            employeeId: emp.id,
            employeeName: emp.user.name,
            designation: emp.designation,
            assignedQueriesCount: new Set(
              queryAssigns.filter((q) => q.employeeId === emp.id).map((q) => q.queryId),
            ).size,
            confirmedDealsCount: empDeals.length,
            confirmedDealValue: round2(
              empDeals.reduce((s, d) => s + Number(d.confirmedBudget.toString()), 0),
            ),
            clientInteractionsCount: intMap.get(emp.id) ?? 0,
            submittedHandoversCount: hndMap.get(emp.id) ?? 0,
            formulaStatus: "NOT_CONFIGURED",
          };
        })
      : [],
  };
}

export async function getEmployeePerformanceReport(
  db: DbClientLike,
  ctx: ServiceContext,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<EmployeePerformanceReportDto> {
  const caps = await assertCanReadReportScope(db, ctx.actor, "EMPLOYEE_PERFORMANCE", {
    ipAddress: ctx.ipAddress,
  });
  return computeEmployeePerformanceReportData(db, caps, rawFilters);
}

export async function computeCancellationRefundReportData(
  db: DbClientLike,
  caps: ReportVisibilityCapabilities,
  rawFilters: Partial<ReportFilterQueryInput> = {},
): Promise<CancellationRefundReportDto> {
  const filters = parseOrThrow(reportFilterQuerySchema, rawFilters);
  const window = await resolveReportContextWindow(db, filters);
  const { startUtc, nextPeriodStartUtc } = window;
  const tz = window.dto.reportingTimezone;
  const trendMonths = enumerateRecentMonthKeys(window.dto.monthKey, filters.trendMonths);
  const trendStartWindow = resolveReportingWindow({
    monthKey: trendMonths[0],
    reportingTimezone: tz,
    currency: window.dto.currency,
  });

  const [cancellationsAll, refundsAll] = await Promise.all([
    db.projectCancellation.findMany({
      where: {
        OR: [
          { requestedAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
          { cancelledAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
          { approvalStatus: "PENDING_ADMIN_APPROVAL" },
        ],
      },
      orderBy: [{ requestedAt: "desc" }],
      select: {
        id: true,
        cancellationCode: true,
        reasonId: true,
        approvalStatus: true,
        approvedRefundAmount: true,
        requestedAt: true,
        approvedAt: true,
        rejectedAt: true,
        cancelledAt: true,
        project: { select: { projectCode: true, title: true } },
        reason: { select: { id: true, reasonCode: true, reasonName: true } },
        allocations: {
          select: {
            employeeId: true,
            responsibilityShare: true,
            justification: true,
            employee: { select: { id: true, designation: true, user: { select: { name: true } } } },
          },
        },
      },
    }),
    caps.canViewFinancialRefunds
      ? db.refund.findMany({
          where: {
            OR: [
              { processedAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
              { createdAt: { gte: trendStartWindow.startUtc, lt: nextPeriodStartUtc } },
              { status: { in: ["PENDING", "UNDER_REVIEW"] } },
            ],
          },
          orderBy: [{ createdAt: "desc" }],
          select: {
            id: true,
            refundCode: true,
            status: true,
            refundAmount: true,
            currency: true,
            paymentMethod: true,
            paymentReference: true,
            processedAt: true,
            createdAt: true,
            cancellation: {
              select: {
                cancellationCode: true,
                project: { select: { projectCode: true } },
              },
            },
            _count: { select: { events: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const cancellationsInPeriod = cancellationsAll.filter(
    (c) =>
      inHalfOpen(c.requestedAt, startUtc, nextPeriodStartUtc) ||
      inHalfOpen(c.cancelledAt, startUtc, nextPeriodStartUtc) ||
      inHalfOpen(c.rejectedAt, startUtc, nextPeriodStartUtc),
  );

  const canMonthMap = new Map(
    trendMonths.map((mk) => [
      mk,
      { monthKey: mk, requestedCount: 0, approvedCount: 0, rejectedCount: 0 },
    ]),
  );
  for (const c of cancellationsAll) {
    const rmk = formatMonthKeyInTimeZone(c.requestedAt, tz);
    const rRow = canMonthMap.get(rmk);
    if (rRow) rRow.requestedCount += 1;
    if (c.approvalStatus === "APPROVED" && (c.cancelledAt || c.approvedAt)) {
      const amk = formatMonthKeyInTimeZone((c.cancelledAt ?? c.approvedAt)!, tz);
      const aRow = canMonthMap.get(amk);
      if (aRow) aRow.approvedCount += 1;
    }
    if (c.approvalStatus === "REJECTED" && c.rejectedAt) {
      const jmk = formatMonthKeyInTimeZone(c.rejectedAt, tz);
      const jRow = canMonthMap.get(jmk);
      if (jRow) jRow.rejectedCount += 1;
    }
  }

  const reasonMap = new Map<string, CancellationReasonSummaryRow>();
  const empRespMap = new Map<
    string,
    { employeeId: string; employeeName: string; designation: string; casesCount: number; totalSharePoints: number }
  >();

  for (const c of cancellationsInPeriod) {
    const existingReason = reasonMap.get(c.reasonId);
    const refundAmt = Number(c.approvedRefundAmount.toString());
    if (existingReason) {
      existingReason.cancellationsCount += 1;
      if (caps.canViewFinancialRefunds && existingReason.approvedRefundAmount !== null) {
        existingReason.approvedRefundAmount = round2(existingReason.approvedRefundAmount + refundAmt);
      }
    } else {
      reasonMap.set(c.reasonId, {
        reasonId: c.reason.id,
        reasonCode: c.reason.reasonCode,
        reasonName: c.reason.reasonName,
        cancellationsCount: 1,
        approvedRefundAmount: caps.canViewFinancialRefunds ? round2(refundAmt) : null,
      });
    }

    if (c.approvalStatus === "APPROVED") {
      for (const al of c.allocations) {
        const share = Number(al.responsibilityShare.toString());
        const existingEmp = empRespMap.get(al.employeeId) ?? {
          employeeId: al.employeeId,
          employeeName: al.employee.user.name,
          designation: al.employee.designation,
          casesCount: 0,
          totalSharePoints: 0,
        };
        existingEmp.casesCount += 1;
        existingEmp.totalSharePoints = round2(existingEmp.totalSharePoints + share);
        empRespMap.set(al.employeeId, existingEmp);
      }
    }
  }

  // Refund analytics strictly exclude FAILED/REJECTED from processed amounts
  const processedInPeriod = refundsAll.filter(
    (r) => r.status === "PROCESSED" && inHalfOpen(r.processedAt, startUtc, nextPeriodStartUtc),
  );
  const pendingActiveRefunds = refundsAll.filter(
    (r) => r.status === "PENDING" || r.status === "UNDER_REVIEW",
  );
  const failedInPeriod = refundsAll.filter(
    (r) => r.status === "FAILED" && inHalfOpen(r.createdAt, startUtc, nextPeriodStartUtc),
  );
  const rejectedInPeriod = refundsAll.filter(
    (r) => r.status === "REJECTED" && inHalfOpen(r.createdAt, startUtc, nextPeriodStartUtc),
  );

  const methodMap = new Map<string, { paymentMethod: string; processedCount: number; processedAmount: number }>();
  for (const r of processedInPeriod) {
    const key = r.paymentMethod ?? "UNSPECIFIED";
    const row = methodMap.get(key) ?? { paymentMethod: key, processedCount: 0, processedAmount: 0 };
    row.processedCount += 1;
    row.processedAmount = round2(row.processedAmount + Number(r.refundAmount.toString()));
    methodMap.set(key, row);
  }

  const refTrendMap = new Map(
    trendMonths.map((mk) => [
      mk,
      { monthKey: mk, processedAmount: 0, processedCount: 0, failedOrRejectedCount: 0 },
    ]),
  );
  for (const r of refundsAll) {
    if (r.status === "PROCESSED" && r.processedAt) {
      const mk = formatMonthKeyInTimeZone(r.processedAt, tz);
      const row = refTrendMap.get(mk);
      if (row) {
        row.processedCount += 1;
        row.processedAmount = round2(row.processedAmount + Number(r.refundAmount.toString()));
      }
    } else if (r.status === "FAILED" || r.status === "REJECTED") {
      const mk = formatMonthKeyInTimeZone(r.createdAt, tz);
      const row = refTrendMap.get(mk);
      if (row) row.failedOrRejectedCount += 1;
    }
  }

  const approvedCapTotal = round2(
    cancellationsInPeriod
      .filter((c) => c.approvalStatus === "APPROVED" && inHalfOpen(c.approvedAt ?? c.cancelledAt, startUtc, nextPeriodStartUtc))
      .reduce((s, c) => s + Number(c.approvedRefundAmount.toString()), 0),
  );

  return {
    reportType: "CANCELLATION_REFUND",
    window: window.dto,
    canViewFinancialRefunds: caps.canViewFinancialRefunds,
    cancellationsSummary: {
      requestsCreatedInPeriod: cancellationsAll.filter((c) =>
        inHalfOpen(c.requestedAt, startUtc, nextPeriodStartUtc),
      ).length,
      approvedInPeriod: cancellationsAll.filter(
        (c) => c.approvalStatus === "APPROVED" && inHalfOpen(c.cancelledAt ?? c.approvedAt, startUtc, nextPeriodStartUtc),
      ).length,
      rejectedInPeriod: cancellationsAll.filter(
        (c) => c.approvalStatus === "REJECTED" && inHalfOpen(c.rejectedAt, startUtc, nextPeriodStartUtc),
      ).length,
      pendingReviewCount: cancellationsAll.filter((c) => c.approvalStatus === "PENDING_ADMIN_APPROVAL").length,
    },
    cancellationsByMonth: Array.from(canMonthMap.values()),
    cancellationsByReason: Array.from(reasonMap.values()),
    responsibilityByEmployee: Array.from(empRespMap.values()).map((r) => ({
      ...r,
      averageSharePercent: r.casesCount > 0 ? round2(r.totalSharePoints / r.casesCount) : null,
    })),
    responsibilityByProjectReason: cancellationsInPeriod.map((c) => ({
      cancellationId: c.id,
      cancellationCode: c.cancellationCode,
      projectCode: c.project.projectCode,
      projectTitle: c.project.title,
      reasonName: c.reason.reasonName,
      approvalStatus: c.approvalStatus,
      cancelledAt: c.cancelledAt ? c.cancelledAt.toISOString() : null,
      allocations: c.allocations.map((a) => ({
        employeeName: a.employee.user.name,
        responsibilityShare: Number(a.responsibilityShare.toString()),
        justification: a.justification,
      })),
    })),
    refundsSummary: caps.canViewFinancialRefunds
      ? {
          redacted: false,
          approvedRefundLimitTotal: approvedCapTotal,
          processedRefundAmount: round2(
            processedInPeriod.reduce((s, r) => s + Number(r.refundAmount.toString()), 0),
          ),
          pendingOrReviewRefundAmount: round2(
            pendingActiveRefunds.reduce((s, r) => s + Number(r.refundAmount.toString()), 0),
          ),
          failedRefundCount: failedInPeriod.length,
          failedRefundAmount: round2(
            failedInPeriod.reduce((s, r) => s + Number(r.refundAmount.toString()), 0),
          ),
          rejectedRefundCount: rejectedInPeriod.length,
          rejectedRefundAmount: round2(
            rejectedInPeriod.reduce((s, r) => s + Number(r.refundAmount.toString()), 0),
          ),
        }
      : {
          redacted: true,
          approvedRefundLimitTotal: null,
          processedRefundAmount: null,
          pendingOrReviewRefundAmount: null,
          failedRefundCount: null,
          failedRefundAmount: null,
          rejectedRefundCount: null,
          rejectedRefundAmount: null,
        },
    refundsByPaymentMethod: caps.canViewFinancialRefunds ? Array.from(methodMap.values()) : [],
    monthlyRefundTrends: caps.canViewFinancialRefunds ? Array.from(refTrendMap.values()) : [],
    refundLedgerHistory: caps.canViewFinancialRefunds
      ? refundsAll.slice(0, 30).map((r) => ({
          refundId: r.id,
          refundCode: r.refundCode,
          cancellationCode: r.cancellation.cancellationCode,
          projectCode: r.cancellation.project.projectCode,
          status: r.status,
          refundAmount: Number(r.refundAmount.toString()),
          currency: r.currency,
          paymentMethod: r.paymentMethod,
          paymentReference: r.paymentReference,
          processedAt: r.processedAt ? r.processedAt.toISOString() : null,
          eventsCount: r._count.events,
        }))
      : [],
  };
}

export async function getCancellationRefundReport(
  db: DbClientLike,
  ctx: ServiceContext,
  rawFilters: Partial<ReportFilterQueryInput> = {},
  requireFinancialLedger = false,
): Promise<CancellationRefundReportDto> {
  const caps = await assertCanReadReportScope(
    db,
    ctx.actor,
    requireFinancialLedger ? "REFUND_LEDGER" : "CANCELLATION_REFUND",
    { ipAddress: ctx.ipAddress },
  );
  return computeCancellationRefundReportData(db, caps, rawFilters);
}

/**
 * Live role-scoped operations dashboard summary for `/dashboard`.
 */
export async function getAgencyDashboardSummary(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<AgencyDashboardDto> {
  await Promise.all([maybeScanHighPriorityReminders(db), maybeScanTimelineReminders(db)]);
  const env = getReportingEnv();
  const now = new Date();
  const todayStartUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const canViewAllProjects = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.PROJECTS_READ_ALL,
    PERMISSION_CODES.REPORTS_PUBLISH,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  const canLaunchProjects = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.PROJECTS_LAUNCH,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  const canViewQueries = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.QUERIES_READ,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  const canViewReports = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.REPORTS_PUBLISH,
    PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
    PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
  ]);
  const canViewHandovers = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.HANDOVERS_SUBMIT,
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
  ]);

  const isDeveloperOnly =
    !canViewAllProjects &&
    !hasAnyPermission(ctx.actor, [
      PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
      PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
      PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
      PERMISSION_CODES.QUERIES_READ,
      PERMISSION_CODES.HANDOVERS_SUBMIT,
    ]);

  const projectScopeWhere = canViewAllProjects
    ? {}
    : ctx.actor.employeeId
      ? { assignments: { some: { employeeId: ctx.actor.employeeId, endedAt: null } } }
      : { id: "00000000-0000-0000-0000-000000000000" };

  const taskScopeWhere = canViewAllProjects
    ? { parentTaskId: null }
    : ctx.actor.employeeId
      ? isDeveloperOnly
        ? {
            parentTaskId: null,
            assignments: { some: { employeeId: ctx.actor.employeeId, endedAt: null } },
          }
        : {
            parentTaskId: null,
            OR: [
              { assignments: { some: { employeeId: ctx.actor.employeeId, endedAt: null } } },
              { project: { assignments: { some: { employeeId: ctx.actor.employeeId, endedAt: null } } } },
            ],
          }
      : { id: "00000000-0000-0000-0000-000000000000" };

  const [
    projects,
    taskStatuses,
    taskGroups,
    recentActivities,
    milestones,
    upcomingTasks,
    activeQueriesCount,
    handovers,
    updates,
    activeHighPriorityCases,
  ] = await Promise.all([
    db.project.findMany({
      where: projectScopeWhere,
      orderBy: [{ deadline: "asc" }],
      take: 30,
      select: {
        id: true,
        projectCode: true,
        title: true,
        status: true,
        priority: true,
        progressPercent: true,
        deadline: true,
        client: { select: { companyName: true } },
        assignments: {
          where: { endedAt: null },
          select: {
            assignmentRole: true,
            employee: { select: { user: { select: { name: true } } } },
          },
        },
      },
    }),
    db.taskStatus.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { displayOrder: "asc" },
    }),
    db.task.groupBy({
      by: ["statusId"],
      where: taskScopeWhere,
      _count: { id: true },
    }),
    db.projectActivity.findMany({
      where: canViewAllProjects ? undefined : { project: projectScopeWhere },
      orderBy: [{ createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        projectId: true,
        description: true,
        eventType: true,
        createdAt: true,
        project: { select: { projectCode: true } },
        actor: { select: { user: { select: { name: true } } } },
      },
    }),
    db.milestone.findMany({
      where: {
        ...(canViewAllProjects ? {} : { project: projectScopeWhere }),
        status: { in: ["PLANNED", "IN_PROGRESS", "DELAYED"] },
        project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
      },
      orderBy: [{ deadline: "asc" }],
      take: 8,
      select: {
        id: true,
        projectId: true,
        title: true,
        status: true,
        deadline: true,
        project: { select: { projectCode: true } },
        tasks: {
          where: { parentTaskId: null },
          select: {
            weight: true,
            status: { select: { progressPercent: true } },
          },
        },
      },
    }),
    db.task.findMany({
      where: {
        ...taskScopeWhere,
        status: { code: { not: "APPROVED_COMPLETED" } },
        project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
      },
      orderBy: [{ deadline: "asc" }],
      take: 8,
      select: {
        id: true,
        taskCode: true,
        projectId: true,
        title: true,
        deadline: true,
        project: { select: { projectCode: true } },
        status: { select: { code: true } },
      },
    }),
    canViewQueries
      ? db.clientQuery.count({
          where: { status: { notIn: ["WON", "LOST", "UNQUALIFIED"] } },
        })
      : Promise.resolve(null),
    canViewHandovers
      ? db.salesHandoverNote.findMany({
          orderBy: [{ handoverAt: "desc" }],
          take: 4,
          select: {
            id: true,
            handoverCode: true,
            status: true,
            handoverAt: true,
            project: { select: { projectCode: true } },
            outgoingEmployee: { select: { user: { select: { name: true } } } },
            incomingEmployee: { select: { user: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    db.projectUpdate.findMany({
      where: {
        ...(canViewAllProjects ? {} : { project: projectScopeWhere }),
        updateType: { in: ["DEVELOPER_UPDATE", "SALES_UPDATE"] },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 5,
      select: {
        id: true,
        projectId: true,
        updateType: true,
        title: true,
        createdAt: true,
        project: { select: { projectCode: true } },
        author: { select: { user: { select: { name: true } } } },
      },
    }),
    db.projectHighPriorityCase.findMany({
      where: {
        status: "ACTIVE",
        project: {
          ...projectScopeWhere,
          status: { notIn: ["DELIVERED", "CANCELLED"] },
        },
      },
      orderBy: [{ escalatedAt: "asc" }],
      take: 25,
      select: {
        id: true,
        projectId: true,
        reason: true,
        escalatedAt: true,
        escalatedBy: {
          select: { user: { select: { name: true } } },
        },
        acknowledgements: {
          select: { employeeId: true },
        },
        project: {
          select: {
            projectCode: true,
            title: true,
            client: { select: { companyName: true } },
            assignments: {
              where: {
                endedAt: null,
                assignmentRole: {
                  in: ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"],
                },
              },
              select: {
                employee: {
                  select: {
                    id: true,
                    user: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const statusLookup = new Map(taskStatuses.map((s) => [s.id, s]));
  const totalProjects = projects.length;
  const projectsDelivered = projects.filter((p) => p.status === "DELIVERED").length;
  const projectsOnHold = projects.filter((p) => p.status === "ON_HOLD").length;
  const activeProjects = projects.filter(
    (p) => p.status !== "DELIVERED" && p.status !== "CANCELLED",
  );
  const projectsInProgress = projects.filter((p) => p.status === "IN_PROGRESS").length;

  let pendingTasks = 0;
  let tasksInReview = 0;
  let tasksCompleted = 0;
  for (const grp of taskGroups) {
    const st = statusLookup.get(grp.statusId);
    if (!st) continue;
    if (st.code === "APPROVED_COMPLETED") {
      tasksCompleted += grp._count.id;
    } else {
      pendingTasks += grp._count.id;
      if (st.code === "SUBMITTED_UNDER_REVIEW") {
        tasksInReview += grp._count.id;
      }
    }
  }
  const overdueTasks = upcomingTasks.filter(
    (t) => t.deadline.getTime() < todayStartUtc.getTime(),
  ).length;
  const overdueMilestones = milestones.filter(
    (m) => m.deadline.getTime() < todayStartUtc.getTime(),
  ).length;

  return {
    generatedAt: now.toISOString(),
    reportingTimezone: env.reportingTimezone,
    roleCodes: ctx.actor.roles,
    capabilities: {
      canViewAllProjects,
      canLaunchProjects,
      canViewQueries,
      canViewReports,
      canViewHandovers,
    },
    kpis: {
      totalProjects,
      activeProjects: activeProjects.length,
      projectsInProgress,
      projectsDelivered,
      projectsOnHold,
      pendingTasks,
      tasksInReview,
      tasksCompleted,
      overdueTasks,
      overdueMilestones,
      activeClientQueries: activeQueriesCount,
    },
    taskStatusDistribution: taskStatuses.map((st) => ({
      statusCode: st.code,
      statusName: st.name,
      count: taskGroups.find((g) => g.statusId === st.id)?._count.id ?? 0,
    })),
    currentProjects: activeProjects.slice(0, 6).map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      clientName: p.client.companyName,
      status: p.status,
      priority: p.priority,
      weightedProgressPercent: Number(p.progressPercent.toString()),
      deadline: p.deadline.toISOString().slice(0, 10),
      projectManagerName:
        p.assignments.find((a) => a.assignmentRole === "PROJECT_MANAGER")?.employee.user.name ?? null,
      salesManagerName:
        p.assignments.find((a) => a.assignmentRole === "SALES_MANAGER")?.employee.user.name ?? null,
      developerCount: p.assignments.filter((a) =>
        ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"].includes(
          a.assignmentRole,
        ),
      ).length,
    })),
    recentActivities: recentActivities.map((a) => ({
      id: a.id,
      projectId: a.projectId,
      projectCode: a.project.projectCode,
      title: a.description,
      activityType: a.eventType,
      actorName: a.actor.user.name,
      createdAt: a.createdAt.toISOString(),
    })),
    milestonesSummary: milestones.map((m) => {
      const totalWeight = m.tasks.reduce((s, t) => s + Number(t.weight.toString()), 0);
      const weightedSum = m.tasks.reduce(
        (s, t) => s + Number(t.weight.toString()) * Number(t.status.progressPercent.toString()),
        0,
      );
      const progressPercent = totalWeight > 0 ? round2(weightedSum / totalWeight) : 0;
      const daysOverdue = Math.max(
        0,
        Math.floor((todayStartUtc.getTime() - m.deadline.getTime()) / 86_400_000),
      );
      return {
        id: m.id,
        projectId: m.projectId,
        projectCode: m.project.projectCode,
        title: m.title,
        status: m.status,
        progressPercent,
        deadline: m.deadline.toISOString().slice(0, 10),
        isOverdue: daysOverdue >= 1,
        daysOverdue,
      };
    }),
    upcomingDeadlines: upcomingTasks.map((t) => {
      const daysOverdue = Math.max(
        0,
        Math.floor((todayStartUtc.getTime() - t.deadline.getTime()) / 86_400_000),
      );
      return {
        id: t.id,
        taskCode: t.taskCode,
        projectId: t.projectId,
        projectCode: t.project.projectCode,
        title: t.title,
        statusCode: t.status.code,
        deadline: t.deadline.toISOString().slice(0, 10),
        isOverdue: daysOverdue >= 1,
        daysOverdue,
      };
    }),
    recentHandovers: handovers.map((h) => ({
      id: h.id,
      handoverCode: h.handoverCode,
      projectCode: h.project.projectCode,
      outgoingName: h.outgoingEmployee.user.name,
      incomingName: h.incomingEmployee.user.name,
      status: h.status,
      handoverAt: h.handoverAt.toISOString(),
    })),
    recentUpdates: updates.map((u) => ({
      id: u.id,
      projectId: u.projectId,
      projectCode: u.project.projectCode,
      updateType: u.updateType,
      title: u.title,
      authorName: u.author.user.name,
      createdAt: u.createdAt.toISOString(),
    })),
    highPriorityProjects: activeHighPriorityCases.map((hp) => {
      const ackIds = new Set(hp.acknowledgements.map((a) => a.employeeId));
      const developers = hp.project.assignments.map((a) => ({
        employeeId: a.employee.id,
        name: a.employee.user.name,
        acknowledged: ackIds.has(a.employee.id),
      }));
      const acknowledgedCount = developers.filter((d) => d.acknowledged).length;
      const currentUserPendingAck = Boolean(
        ctx.actor.employeeId &&
          developers.some((d) => d.employeeId === ctx.actor.employeeId && !d.acknowledged),
      );
      const daysElapsed = Math.max(0, Math.floor((now.getTime() - hp.escalatedAt.getTime()) / 86_400_000));
      return {
        escalationId: hp.id,
        projectId: hp.projectId,
        projectCode: hp.project.projectCode,
        projectTitle: hp.project.title,
        clientName: hp.project.client.companyName,
        reason: hp.reason,
        escalatedByName: hp.escalatedBy.user.name,
        escalatedAt: hp.escalatedAt.toISOString(),
        daysElapsed,
        acknowledgedCount,
        requiredDeveloperCount: developers.length,
        currentUserPendingAck,
        developers,
      };
    }),
  };
}
