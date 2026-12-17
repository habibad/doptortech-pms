import type {
  KpiFormulaStatus,
  KpiResultStatus,
  ReportingPeriodStatus,
  ReportingPeriodType,
  RoleCode,
} from "@/generated/prisma/enums";

export interface KpiMetricScoreDto {
  id: string;
  metricCode: string;
  metricName: string;
  calculationDescription: string;
  rawValue: string | null;
  normalizedScore: string;
  weightSnapshot: string | null;
  weightedScore: string | null;
  evidenceSummary: Record<string, unknown> | null;
}

export interface DeveloperKpiSnapshotDto {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  designation: string;
  departmentName: string;
  roleCode: RoleCode;
  roleName: string;
  periodId: string;
  periodName: string;
  periodStartDate: string;
  periodEndDate: string;
  periodStatus: ReportingPeriodStatus;
  formulaVersionId: string;
  formulaVersionName: string;
  formulaVersionNumber: number;
  formulaStatus: KpiFormulaStatus;
  calculationVersion: number;
  isLatest: boolean;
  finalScore: string | null;
  resultStatus: KpiResultStatus;
  notes: string | null;
  calculationEvidence: Record<string, unknown> | null;
  calculatedAt: string;
  calculatedByName: string | null;
  publishedAt: string | null;
  publishedByName: string | null;
  metrics: KpiMetricScoreDto[];
}

export interface KpiFormulaVersionDto {
  id: string;
  versionName: string;
  versionNumber: number;
  status: KpiFormulaStatus;
  effectiveFrom: string;
  effectiveUntil: string | null;
  metrics: Array<{
    id: string;
    roleId: string;
    roleCode: RoleCode;
    roleName: string;
    metricCode: string;
    metricName: string;
    weight: string | null;
    calculationDescription: string;
    isActive: boolean;
  }>;
}

export interface ReportingPeriodDto {
  id: string;
  periodName: string;
  startDate: string;
  endDate: string;
  periodType: ReportingPeriodType;
  status: ReportingPeriodStatus;
}

export interface DeveloperKpiDashboardDto {
  periods: ReportingPeriodDto[];
  developers: Array<{
    id: string;
    name: string;
    email: string;
    designation: string;
    departmentName: string;
  }>;
  formulas: KpiFormulaVersionDto[];
  snapshots: DeveloperKpiSnapshotDto[];
  canManageKpis: boolean;
}
