import "server-only";
import type { MonthlyReportStatus, ReportType } from "@/generated/prisma/enums";
import type { DbClientLike } from "./base-repository";

export const PERSISTED_REPORT_SUMMARY_SELECT = {
  id: true,
  periodId: true,
  reportType: true,
  reportingTimezone: true,
  reportStatus: true,
  versionNumber: true,
  isLatest: true,
  notes: true,
  filtersJson: true,
  generatedAt: true,
  publishedAt: true,
  period: {
    select: {
      id: true,
      periodName: true,
      startDate: true,
      endDate: true,
      periodType: true,
      status: true,
    },
  },
  generatedBy: {
    select: {
      id: true,
      user: { select: { name: true } },
    },
  },
  publishedBy: {
    select: {
      id: true,
      user: { select: { name: true } },
    },
  },
} as const;

export async function lockReportingPeriodForUpdate(
  tx: DbClientLike,
  periodId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "reporting_periods" WHERE "id" = ${periodId}::uuid FOR UPDATE
  `;
}

export async function findPersistedReports(
  db: DbClientLike,
  filters: {
    periodId?: string;
    reportType?: ReportType;
    reportStatus?: MonthlyReportStatus;
  } = {},
) {
  return db.monthlyReport.findMany({
    where: {
      ...(filters.periodId ? { periodId: filters.periodId } : {}),
      ...(filters.reportType ? { reportType: filters.reportType } : {}),
      ...(filters.reportStatus ? { reportStatus: filters.reportStatus } : {}),
    },
    orderBy: [{ period: { startDate: "desc" } }, { versionNumber: "desc" }, { generatedAt: "desc" }],
    select: PERSISTED_REPORT_SUMMARY_SELECT,
  });
}

export async function findPersistedReportDetailById(db: DbClientLike, reportId: string) {
  return db.monthlyReport.findUnique({
    where: { id: reportId },
    select: {
      ...PERSISTED_REPORT_SUMMARY_SELECT,
      snapshotPayload: true,
    },
  });
}
