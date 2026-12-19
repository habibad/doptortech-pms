import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  MonthlyReportStatus,
  ReportType,
  RoleCode,
  type PrismaClient,
} from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { hashPassword } from "@/server/auth/password";
import { createPrismaClient } from "@/server/database/prisma-client";
import type {
  EmployeePerformanceReportDto,
  ExecutiveOverviewReportDto,
  ReportingWindowDto,
} from "@/modules/reports/types/report.types";

let activeCookieJar: Record<string, string> = {};

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = activeCookieJar[name];
      return value ? { name, value } : undefined;
    },
  })),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as exportReportGet } from "@/app/api/reports/[id]/export/route";

const TEST_DOMAIN = "stagec-csv-export.doptortech.local";
const ORIGIN = "http://localhost:3000";

function applySetCookie(response: Response) {
  const rawSetCookie = response.headers.get("set-cookie");
  if (!rawSetCookie) return;
  const firstPair = rawSetCookie.split(";")[0];
  if (!firstPair) return;
  const eqIdx = firstPair.indexOf("=");
  if (eqIdx === -1) return;
  const name = firstPair.slice(0, eqIdx).trim();
  const value = firstPair.slice(eqIdx + 1).trim();
  if (!value || rawSetCookie.toLowerCase().includes("max-age=0")) {
    delete activeCookieJar[name];
  } else {
    activeCookieJar[name] = value;
  }
}

describe("Stage C Structured CSV Export & Formula Sanitization (DB Integration)", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdPeriodIds: string[] = [];
  const createdReportIds: string[] = [];

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  afterAll(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
      if (createdReportIds.length > 0 || createdPeriodIds.length > 0) {
        const reports = await tx.monthlyReport.findMany({
          where: {
            OR: [
              ...(createdReportIds.length > 0 ? [{ id: { in: createdReportIds } }] : []),
              ...(createdPeriodIds.length > 0 ? [{ periodId: { in: createdPeriodIds } }] : []),
            ],
          },
          select: { id: true },
        });
        const reportIds = reports.map((r) => r.id);
        if (reportIds.length > 0) {
          await tx.monthlyEmployeeReport.deleteMany({ where: { reportId: { in: reportIds } } });
          await tx.monthlyReportMetric.deleteMany({ where: { reportId: { in: reportIds } } });
          await tx.monthlyReport.deleteMany({ where: { id: { in: reportIds } } });
        }
      }
      if (createdPeriodIds.length > 0) {
        await tx.reportingPeriod.deleteMany({ where: { id: { in: createdPeriodIds } } });
      }
      if (createdUserIds.length > 0) {
        await tx.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
        await tx.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
        await tx.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
        await tx.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    });
    await prisma.$disconnect();
  });

  async function seedUser(roleCode: RoleCode) {
    const suffix = randomUUID().slice(0, 8);
    const email = `csv-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const user = await prisma.user.create({
      data: {
        name: `CSV User ${suffix}`,
        email,
        passwordHash: await hashPassword("StageCExport123!"),
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: roleCode,
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });
    createdUserIds.push(user.id);
    return { user, employeeId: user.employee!.id };
  }

  async function loginAs(email: string) {
    activeCookieJar = {};
    const res = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email, password: "StageCExport123!" }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  it("exports structured CSV for executive & performance reports, escapes formula payloads, enforces redaction and RBAC", async () => {
    const admin = await seedUser(RoleCode.ADMIN_CEO);
    const assigner = await seedUser(RoleCode.PROJECT_ASSIGNER);
    const dev = await seedUser(RoleCode.DEVELOPER);

    const period = await prisma.reportingPeriod.create({
      data: {
        periodName: `=CMD|'/C calc'!A0 StageC ${randomUUID().slice(0, 6)}`,
        periodType: "MONTHLY",
        startDate: new Date("2023-04-01"),
        endDate: new Date("2023-04-30"),
        status: "OPEN",
      },
    });
    createdPeriodIds.push(period.id);

    const windowDto: ReportingWindowDto = {
      monthKey: "2023-04",
      label: "April 2023",
      startDate: "2023-04-01",
      endDate: "2023-04-30",
      nextPeriodStartDate: "2023-05-01",
      startIso: "2023-03-31T18:00:00.000Z",
      nextPeriodStartIso: "2023-04-30T18:00:00.000Z",
      previousMonthKey: "2023-03",
      previousStartDate: "2023-03-01",
      previousEndDate: "2023-03-31",
      reportingTimezone: "Asia/Dhaka",
      currency: "USD",
    };

    const execPayload: ExecutiveOverviewReportDto = {
      reportType: "MONTHLY_EXECUTIVE",
      window: windowDto,
      capabilities: {
        canPublishReports: true,
        canViewDeveloperKpis: true,
        canViewFinancialRefunds: true,
        canViewSalesAnalytics: true,
        canViewProjectAnalytics: true,
      },
      operational: {
        totalQueriesReceived: 12,
        assignedQueries: 10,
        qualifiedQueries: 7,
        confirmedDeals: 4,
        lostDeals: 2,
        confirmedDealValue: 18500,
        projectsLaunched: 4,
        projectsDelivered: 2,
        activeProjects: 5,
        projectsCancelled: 1,
        approvedRefundAmount: 900,
        processedRefundAmount: 450,
        avgDeliveryDurationDays: 21.5,
        overdueTasksCount: 3,
        samePeriodDealConversionPercent: 33.3,
        samePeriodQueryToLaunchRatioPercent: 33.3,
      },
      previousMonthComparison: {
        queriesReceived: { current: 12, previous: 9, delta: 3, deltaPercent: 33.3 },
        qualifiedQueries: { current: 7, previous: 5, delta: 2, deltaPercent: 40 },
        confirmedDeals: { current: 4, previous: 3, delta: 1, deltaPercent: 33.3 },
        projectsLaunched: { current: 4, previous: 2, delta: 2, deltaPercent: 100 },
        projectsDelivered: { current: 2, previous: 2, delta: 0, deltaPercent: 0 },
        projectsCancelled: { current: 1, previous: 0, delta: 1, deltaPercent: null },
      },
      cohortConversion: {
        cohortMonthLabel: "April 2023",
        queriesInCohort: 12,
        qualifiedFromCohort: 7,
        wonFromCohort: 4,
        launchedFromCohort: 4,
        deliveredFromCohort: 2,
        cohortQualificationRatePercent: 58.3,
        cohortDealConversionPercent: 33.3,
        cohortLaunchRatePercent: 33.3,
        cohortDeliveryRatePercent: 16.7,
      },
      kpiOverview: {
        redacted: false,
        publishedSnapshotsCount: 1,
        draftSnapshotsCount: 0,
        insufficientDataCount: 0,
        averagePublishedScore: 88.5,
        formulaGovernance: [],
        publishedDevelopers: [
          {
            employeeId: dev.employeeId,
            employeeName: "@evilDeveloper",
            designation: "Senior Engineer",
            periodName: period.periodName,
            finalScore: 88.5,
            resultStatus: "PUBLISHED",
            formulaVersionName: "Developer KPI v1",
            calculationVersion: 1,
            publishedAt: "2023-05-01T10:00:00.000Z",
          },
        ],
      },
      servicePerformance: [],
      leadSourcePerformance: [],
      cancellationReasons: [],
    };

    const execReport = await prisma.monthlyReport.create({
      data: {
        periodId: period.id,
        reportType: ReportType.MONTHLY_EXECUTIVE,
        reportStatus: MonthlyReportStatus.DRAFT,
        versionNumber: 1,
        isLatest: true,
        generatedById: admin.employeeId,
        generatedAt: new Date(),
        notes: "+SUM(A1:A2)",
        snapshotPayload: execPayload as object,
      },
    });
    createdReportIds.push(execReport.id);

    const perfPayload: EmployeePerformanceReportDto = {
      reportType: "EMPLOYEE_PERFORMANCE",
      window: windowDto,
      canViewDeveloperKpis: true,
      canViewSalesWorkload: true,
      approvedDeveloperFormula: {
        versionName: "Developer KPI v1",
        versionNumber: 1,
        status: "ACTIVE",
        metrics: [],
      },
      unconfiguredRoleFormulas: [],
      developerKpis: [
        {
          snapshotId: randomUUID(),
          employeeId: dev.employeeId,
          employeeName: "=1+1 Dev",
          designation: "Senior Engineer",
          departmentName: "Engineering",
          periodId: period.id,
          periodName: period.periodName,
          formulaVersionName: "Developer KPI v1",
          calculationVersion: 1,
          finalScore: 91.2,
          resultStatus: "PUBLISHED",
          publishedAt: "2023-05-01T10:00:00.000Z",
          metrics: [
            {
              metricCode: "APPROVED_DELIVERABLE_COMPLETION",
              metricName: "Approved Deliverables",
              normalizedScore: 95,
              weightSnapshot: 40,
              weightedScore: 38,
            },
            {
              metricCode: "ONTIME_TASK_COMPLETION",
              metricName: "On-time Tasks",
              normalizedScore: 90,
              weightSnapshot: 25,
              weightedScore: 22.5,
            },
            {
              metricCode: "REVISION_REWORK_SCORE",
              metricName: "Revision / Rework",
              normalizedScore: 85,
              weightSnapshot: 20,
              weightedScore: 17,
            },
            {
              metricCode: "CANCELLATION_IMPACT",
              metricName: "Cancellation Impact",
              normalizedScore: 100,
              weightSnapshot: 15,
              weightedScore: 15,
            },
          ],
        },
      ],
      salesWorkload: [
        {
          employeeId: assigner.employeeId,
          employeeName: "-SalesRep",
          designation: "Sales Executive",
          assignedQueriesCount: 6,
          confirmedDealsCount: 2,
          confirmedDealValue: 5000,
          clientInteractionsCount: 14,
          submittedHandoversCount: 2,
          formulaStatus: "NOT_CONFIGURED",
        },
      ],
    };

    const perfReport = await prisma.monthlyReport.create({
      data: {
        periodId: period.id,
        reportType: ReportType.EMPLOYEE_PERFORMANCE,
        reportStatus: MonthlyReportStatus.DRAFT,
        versionNumber: 1,
        isLatest: true,
        generatedById: admin.employeeId,
        generatedAt: new Date(),
        snapshotPayload: perfPayload as object,
      },
    });
    createdReportIds.push(perfReport.id);

    // 1. Developer cannot export any persisted report
    await loginAs(dev.user.email);
    const devRes = await exportReportGet(
      new Request(`${ORIGIN}/api/reports/${execReport.id}/export`),
      { params: Promise.resolve({ id: execReport.id }) },
    );
    expect(devRes.status).toBe(403);

    // 2. Project Assigner receives redacted executive report (refunds & KPI PII stripped)
    await loginAs(assigner.user.email);
    const assignerRes = await exportReportGet(
      new Request(`${ORIGIN}/api/reports/${execReport.id}/export`),
      { params: Promise.resolve({ id: execReport.id }) },
    );
    expect(assignerRes.status).toBe(200);
    const assignerCsv = await assignerRes.text();
    expect(assignerCsv).toContain("Approved Refund Amount,REDACTED");
    expect(assignerCsv).toContain("Processed Refund Amount,REDACTED");
    expect(assignerCsv).not.toContain("@evilDeveloper");

    // 3. Admin gets full structured CSV with formula-injection protection and no raw JSON dump
    await loginAs(admin.user.email);
    const adminExecRes = await exportReportGet(
      new Request(`${ORIGIN}/api/reports/${execReport.id}/export`),
      { params: Promise.resolve({ id: execReport.id }) },
    );
    expect(adminExecRes.status).toBe(200);
    expect(adminExecRes.headers.get("cache-control")).toBe("private, no-store");
    expect(adminExecRes.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    const execCsv = await adminExecRes.text();
    expect(execCsv).toContain("'+SUM(A1:A2)");
    expect(execCsv).toContain("'=CMD|'/C calc'!A0");
    expect(execCsv).toContain("'@evilDeveloper");
    expect(execCsv).not.toContain("Raw Snapshot JSON");
    expect(execCsv).toContain("Processed Refund Amount,450");

    const adminPerfRes = await exportReportGet(
      new Request(`${ORIGIN}/api/reports/${perfReport.id}/export`),
      { params: Promise.resolve({ id: perfReport.id }) },
    );
    expect(adminPerfRes.status).toBe(200);
    const perfCsv = await adminPerfRes.text();
    expect(perfCsv).toContain(
      "Developer KPIs,Employee ID,Employee Name,Designation,Department,Reporting Month,KPI Status,KPI Score,Approved Deliverable Completion,On-time Task Completion,Revision / Rework Score,Responsibility-based Cancellation Impact,Formula Version,Calculation Version,Published At",
    );
    expect(perfCsv).toContain("'=1+1 Dev,Senior Engineer,Engineering,'=CMD|'/C calc'!A0");
    expect(perfCsv).toContain("PUBLISHED,91.2,95,90,85,100,Developer KPI v1,1");
    expect(perfCsv).toContain("'-SalesRep,Sales Executive,6,2,5000,14,2,NOT_CONFIGURED");
  });
});
