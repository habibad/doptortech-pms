import type {
  KpiFormulaStatus,
  KpiResultStatus,
  MonthlyReportStatus,
  ProjectStatus,
  ReportType,
  RoleCode,
} from "@/generated/prisma/enums";

export interface ReportingWindowDto {
  monthKey: string;
  label: string;
  startDate: string;
  endDate: string;
  nextPeriodStartDate: string;
  startIso: string;
  nextPeriodStartIso: string;
  previousMonthKey: string;
  previousStartDate: string;
  previousEndDate: string;
  reportingTimezone: string;
  currency: string;
}

export interface PeriodDeltaMetric {
  current: number;
  previous: number;
  delta: number;
  deltaPercent: number | null;
}

export interface ServicePerformanceRow {
  serviceId: string;
  serviceName: string;
  queriesCount: number;
  confirmedDealsCount: number;
  confirmedBudget: number;
  projectsCount: number;
  deliveredProjectsCount: number;
  onTimeDeliveredCount: number;
  onTimeRatePercent: number | null;
  cohortDealConversionPercent: number | null;
}

export interface LeadSourcePerformanceRow {
  leadSourceId: string;
  leadSourceName: string;
  queriesCount: number;
  qualifiedCount: number;
  confirmedDealsCount: number;
  projectsLaunchedCount?: number;
  confirmedBudget: number;
  operationalConversionPercent: number | null;
  cohortConversionPercent: number | null;
}

export interface LeadSourceProjectBreakdownRow {
  leadSourceId: string;
  leadSourceName: string;
  totalProjects: number;
  launchedInPeriod: number;
  activeProjects: number;
  deliveredProjects: number;
  totalBudget: number;
}

export interface LeadSourceProfileProjectBreakdownRow {
  leadSourceId: string;
  leadSourceName: string;
  profileName: string;
  totalProjects: number;
  launchedInPeriod: number;
  activeProjects: number;
  deliveredProjects: number;
  totalBudget: number;
}

export interface LeadSourceProfileRow {
  leadSourceId: string;
  leadSourceName: string;
  profileName: string;
  queriesCount: number;
  qualifiedCount: number;
  confirmedDealsCount: number;
  projectsLaunchedCount: number;
  confirmedBudget: number;
  operationalConversionPercent: number | null;
  cohortConversionPercent: number | null;
}

export interface CancellationReasonSummaryRow {
  reasonId: string;
  reasonCode: string;
  reasonName: string;
  cancellationsCount: number;
  approvedRefundAmount: number | null;
}

export interface ExecutiveOverviewReportDto {
  reportType: "MONTHLY_EXECUTIVE";
  window: ReportingWindowDto;
  capabilities: {
    canPublishReports: boolean;
    canViewDeveloperKpis: boolean;
    canViewFinancialRefunds: boolean;
    canViewSalesAnalytics: boolean;
    canViewProjectAnalytics: boolean;
  };
  operational: {
    totalQueriesReceived: number;
    assignedQueries: number;
    qualifiedQueries: number;
    confirmedDeals: number;
    lostDeals: number;
    confirmedDealValue: number;
    projectsLaunched: number;
    projectsDelivered: number;
    activeProjects: number;
    projectsCancelled: number;
    overdueTasksCount: number;
    avgDeliveryDurationDays: number | null;
    samePeriodDealConversionPercent: number | null;
    samePeriodQueryToLaunchRatioPercent: number | null;
    approvedRefundAmount: number | null;
    processedRefundAmount: number | null;
  };
  previousMonthComparison: {
    queriesReceived: PeriodDeltaMetric;
    qualifiedQueries: PeriodDeltaMetric;
    confirmedDeals: PeriodDeltaMetric;
    projectsLaunched: PeriodDeltaMetric;
    projectsDelivered: PeriodDeltaMetric;
    projectsCancelled: PeriodDeltaMetric;
  };
  cohortConversion: {
    cohortMonthLabel: string;
    queriesInCohort: number;
    qualifiedFromCohort: number;
    wonFromCohort: number;
    launchedFromCohort: number;
    deliveredFromCohort: number;
    cohortQualificationRatePercent: number | null;
    cohortDealConversionPercent: number | null;
    cohortLaunchRatePercent: number | null;
    cohortDeliveryRatePercent: number | null;
  };
  kpiOverview: {
    redacted: boolean;
    publishedSnapshotsCount: number;
    draftSnapshotsCount: number;
    insufficientDataCount: number;
    averagePublishedScore: number | null;
    formulaGovernance: Array<{
      roleCode: RoleCode;
      versionName: string;
      status: KpiFormulaStatus;
    }>;
    publishedDevelopers: Array<{
      employeeId: string;
      employeeName: string;
      designation: string;
      periodName: string;
      finalScore: number | null;
      resultStatus: KpiResultStatus;
      formulaVersionName: string;
      calculationVersion: number;
      publishedAt: string | null;
    }>;
  };
  servicePerformance: ServicePerformanceRow[];
  leadSourcePerformance: LeadSourcePerformanceRow[];
  cancellationReasons: CancellationReasonSummaryRow[];
}

export interface SalesCrmReportDto {
  reportType: "SALES_CRM";
  window: ReportingWindowDto;
  summary: {
    totalQueriesReceived: number;
    assignedQueriesInPeriod: number;
    qualifiedQueriesInPeriod: number;
    unqualifiedQueriesInPeriod: number;
    proposalsCreated: number;
    proposalVersionsCount: number;
    proposalsAccepted: number;
    confirmedDeals: number;
    lostDeals: number;
    confirmedDealValue: number;
    estimatedPipelineValue: number;
    operationalConversionPercent: number | null;
    cohortConversionPercent: number | null;
    cohortQueriesCount: number;
    cohortWonCount: number;
  };
  byStatus: Array<{ status: string; count: number }>;
  byLeadSource: LeadSourcePerformanceRow[];
  byLeadSourceProfile?: LeadSourceProfileRow[];
  byService: ServicePerformanceRow[];
  bySalesMember: Array<{
    employeeId: string;
    employeeName: string;
    assignedQueriesCount: number;
    activitiesLoggedCount: number;
    clientInteractionsCount: number;
    proposalsCreatedCount: number;
    confirmedDealsCount: number;
    confirmedDealValue: number;
  }>;
  bySalesManager: Array<{
    employeeId: string;
    employeeName: string;
    managedProjectsCount: number;
    verifiedBriefsCount: number;
  }>;
  monthlyTrends: Array<{
    monthKey: string;
    queriesReceived: number;
    qualifiedQueries: number;
    confirmedDeals: number;
    lostDeals: number;
    confirmedBudget: number;
  }>;
  recentDeals: Array<{
    id: string;
    dealCode: string;
    queryCode: string;
    clientName: string;
    status: string;
    confirmedBudget: number;
    currency: string;
    eventAt: string;
  }>;
}

export interface ProjectDeliveryReportDto {
  reportType: "PROJECT_DELIVERY";
  window: ReportingWindowDto;
  summary: {
    totalPortfolioProjects: number;
    projectsLaunchedInPeriod: number;
    projectsDeliveredInPeriod: number;
    projectsCancelledInPeriod: number;
    activeProjectsCount: number;
    taskCompletedPendingDeliveryCount: number;
    avgWeightedProgressPercent: number | null;
    avgDeliveryDurationDays: number | null;
    overdueTasksCount: number;
    totalTasksCreatedInPeriod: number;
    approvedCompletedTasksInPeriod: number;
    deliverablesSubmittedInPeriod: number;
    deliverablesApprovedInPeriod: number;
    deliverablesRevisionInPeriod: number;
    scopeChangesRequestedInPeriod: number;
    scopeChangesApprovedInPeriod: number;
  };
  byStatus: Array<{ status: ProjectStatus; count: number }>;
  byLeadSource?: LeadSourceProjectBreakdownRow[];
  byLeadSourceProfile?: LeadSourceProfileProjectBreakdownRow[];
  byService: ServicePerformanceRow[];
  byProjectManager: Array<{
    employeeId: string;
    employeeName: string;
    totalProjects: number;
    activeProjects: number;
    deliveredProjects: number;
    avgProgressPercent: number | null;
  }>;
  bySalesManager: Array<{
    employeeId: string;
    employeeName: string;
    totalProjects: number;
    deliveredProjects: number;
  }>;
  byDeveloper: Array<{
    employeeId: string;
    employeeName: string;
    assignedProjects: number;
    assignedLeafTasks: number;
    approvedCompletedTasks: number;
    overdueTasks: number;
    approvedDeliverables: number;
  }>;
  taskStatusDistribution: Array<{ statusCode: string; statusName: string; count: number }>;
  monthlyTrends: Array<{
    monthKey: string;
    launchedCount: number;
    deliveredCount: number;
    cancelledCount: number;
    deliverablesSubmittedCount: number;
    deliverablesApprovedCount: number;
  }>;
  portfolioProjects: Array<{
    id: string;
    projectCode: string;
    title: string;
    clientName: string;
    projectManagerName: string;
    status: ProjectStatus;
    weightedProgressPercent: number;
    deadline: string;
    launchDate: string;
    deliveredAt: string | null;
    isOverdue: boolean;
    leadSourceName?: string | null;
    sourceProfileName?: string | null;
  }>;
}

export interface EmployeePerformanceReportDto {
  reportType: "EMPLOYEE_PERFORMANCE";
  window: ReportingWindowDto;
  canViewDeveloperKpis: boolean;
  canViewSalesWorkload: boolean;
  approvedDeveloperFormula: {
    versionName: string;
    versionNumber: number;
    status: KpiFormulaStatus;
    metrics: Array<{ metricCode: string; metricName: string; weight: number | null }>;
  };
  unconfiguredRoleFormulas: Array<{
    roleCode: RoleCode;
    versionName: string;
    status: KpiFormulaStatus;
  }>;
  developerKpis: Array<{
    snapshotId: string;
    employeeId: string;
    employeeName: string;
    designation: string;
    departmentName: string;
    periodId: string;
    periodName: string;
    formulaVersionName: string;
    calculationVersion: number;
    resultStatus: KpiResultStatus;
    finalScore: number | null;
    publishedAt: string | null;
    metrics: Array<{
      metricCode: string;
      metricName: string;
      normalizedScore: number;
      weightSnapshot: number | null;
      weightedScore: number | null;
    }>;
  }>;
  salesWorkload: Array<{
    employeeId: string;
    employeeName: string;
    designation: string;
    assignedQueriesCount: number;
    confirmedDealsCount: number;
    confirmedDealValue: number;
    clientInteractionsCount: number;
    submittedHandoversCount: number;
    formulaStatus: KpiFormulaStatus;
  }>;
}

export interface CancellationRefundReportDto {
  reportType: "CANCELLATION_REFUND";
  window: ReportingWindowDto;
  canViewFinancialRefunds: boolean;
  cancellationsSummary: {
    requestsCreatedInPeriod: number;
    approvedInPeriod: number;
    rejectedInPeriod: number;
    pendingReviewCount: number;
  };
  cancellationsByMonth: Array<{
    monthKey: string;
    requestedCount: number;
    approvedCount: number;
    rejectedCount: number;
  }>;
  cancellationsByReason: CancellationReasonSummaryRow[];
  responsibilityByEmployee: Array<{
    employeeId: string;
    employeeName: string;
    designation: string;
    casesCount: number;
    totalSharePoints: number;
    averageSharePercent: number | null;
  }>;
  responsibilityByProjectReason: Array<{
    cancellationId: string;
    cancellationCode: string;
    projectCode: string;
    projectTitle: string;
    reasonName: string;
    approvalStatus: string;
    cancelledAt: string | null;
    allocations: Array<{
      employeeName: string;
      responsibilityShare: number;
      justification: string;
    }>;
  }>;
  refundsSummary: {
    redacted: boolean;
    approvedRefundLimitTotal: number | null;
    processedRefundAmount: number | null;
    pendingOrReviewRefundAmount: number | null;
    failedRefundCount: number | null;
    failedRefundAmount: number | null;
    rejectedRefundCount: number | null;
    rejectedRefundAmount: number | null;
  };
  refundsByPaymentMethod: Array<{
    paymentMethod: string;
    processedCount: number;
    processedAmount: number;
  }>;
  monthlyRefundTrends: Array<{
    monthKey: string;
    processedAmount: number;
    processedCount: number;
    failedOrRejectedCount: number;
  }>;
  refundLedgerHistory: Array<{
    refundId: string;
    refundCode: string;
    cancellationCode: string;
    projectCode: string;
    status: string;
    refundAmount: number;
    currency: string;
    paymentMethod: string | null;
    paymentReference: string | null;
    processedAt: string | null;
    eventsCount: number;
  }>;
}

export interface PersistedReportSummaryDto {
  id: string;
  periodId: string;
  periodName: string;
  periodStartDate: string;
  periodEndDate: string;
  reportType: ReportType;
  reportingTimezone: string;
  reportStatus: MonthlyReportStatus;
  versionNumber: number;
  isLatest: boolean;
  notes: string | null;
  generatedAt: string;
  generatedByName: string;
  publishedAt: string | null;
  publishedByName: string | null;
  filtersJson: Record<string, unknown> | null;
}

export interface PersistedReportDetailDto extends PersistedReportSummaryDto {
  snapshotPayload: unknown;
}

export interface AgencyDashboardDto {
  generatedAt: string;
  reportingTimezone: string;
  roleCodes: RoleCode[];
  capabilities: {
    canViewAllProjects: boolean;
    canLaunchProjects: boolean;
    canViewQueries: boolean;
    canViewReports: boolean;
    canViewHandovers: boolean;
  };
  kpis: {
    totalProjects: number;
    activeProjects: number;
    projectsInProgress: number;
    projectsDelivered: number;
    projectsOnHold: number;
    pendingTasks: number;
    tasksInReview?: number;
    tasksCompleted?: number;
    overdueTasks: number;
    overdueMilestones: number;
    activeClientQueries: number | null;
  };
  taskStatusDistribution: Array<{
    statusCode: string;
    statusName: string;
    count: number;
  }>;
  currentProjects: Array<{
    id: string;
    projectCode: string;
    title: string;
    clientName: string;
    status: ProjectStatus;
    priority: string;
    weightedProgressPercent: number;
    deadline: string;
    projectManagerName: string | null;
    salesManagerName: string | null;
    developerCount: number;
  }>;
  recentActivities: Array<{
    id: string;
    projectId: string;
    projectCode: string;
    title: string;
    activityType: string;
    actorName: string;
    createdAt: string;
  }>;
  milestonesSummary: Array<{
    id: string;
    projectId: string;
    projectCode: string;
    title: string;
    status: string;
    progressPercent: number;
    deadline: string;
    isOverdue: boolean;
    daysOverdue: number;
  }>;
  upcomingDeadlines: Array<{
    id: string;
    taskCode: string;
    projectId: string;
    projectCode: string;
    title: string;
    statusCode: string;
    deadline: string;
    isOverdue: boolean;
    daysOverdue: number;
  }>;
  recentHandovers: Array<{
    id: string;
    handoverCode: string;
    projectCode: string;
    outgoingName: string;
    incomingName: string;
    status: string;
    handoverAt: string;
  }>;
  recentUpdates: Array<{
    id: string;
    projectId: string;
    projectCode: string;
    updateType: string;
    title: string;
    authorName: string;
    createdAt: string;
  }>;
  highPriorityProjects: Array<{
    escalationId: string;
    projectId: string;
    projectCode: string;
    projectTitle: string;
    clientName: string;
    reason: string;
    escalatedByName: string;
    escalatedAt: string;
    daysElapsed: number;
    acknowledgedCount: number;
    requiredDeveloperCount: number;
    currentUserPendingAck: boolean;
    developers: Array<{
      employeeId: string;
      name: string;
      acknowledged: boolean;
    }>;
  }>;
}
