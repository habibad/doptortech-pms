import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DbClientLike } from "./base-repository";

export const KPI_RESULT_SELECT = {
  id: true,
  employeeId: true,
  roleId: true,
  periodId: true,
  formulaVersionId: true,
  calculationVersion: true,
  isLatest: true,
  finalScore: true,
  resultStatus: true,
  notes: true,
  calculationEvidence: true,
  calculatedAt: true,
  publishedAt: true,
  employee: {
    select: {
      id: true,
      designation: true,
      department: { select: { name: true } },
      user: { select: { id: true, name: true, email: true, isActive: true } },
    },
  },
  role: {
    select: { id: true, code: true, name: true },
  },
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
  formulaVersion: {
    select: {
      id: true,
      versionName: true,
      versionNumber: true,
      status: true,
    },
  },
  calculatedBy: {
    select: { id: true, user: { select: { name: true } } },
  },
  publishedBy: {
    select: { id: true, user: { select: { name: true } } },
  },
  metricResults: {
    orderBy: [{ weightSnapshot: "desc" as const }],
    select: {
      id: true,
      metricDefinitionId: true,
      rawValue: true,
      normalizedScore: true,
      weightSnapshot: true,
      weightedScore: true,
      evidenceSummary: true,
      metricDefinition: {
        select: {
          metricCode: true,
          metricName: true,
          calculationDescription: true,
        },
      },
    },
  },
} satisfies Prisma.EmployeeKpiResultSelect;

export type KpiResultRecord = Prisma.EmployeeKpiResultGetPayload<{
  select: typeof KPI_RESULT_SELECT;
}>;

export async function findKpiFormulaVersions(db: DbClientLike) {
  return db.kpiFormulaVersion.findMany({
    orderBy: [{ status: "asc" }, { versionNumber: "desc" }, { versionName: "asc" }],
    include: {
      metricDefinitions: {
        orderBy: [{ weight: "desc" }, { metricName: "asc" }],
        include: {
          role: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
}

export async function findActiveDeveloperFormula(db: DbClientLike) {
  return db.kpiFormulaVersion.findFirst({
    where: {
      status: "ACTIVE",
      metricDefinitions: {
        some: {
          isActive: true,
          role: { code: "DEVELOPER" },
        },
      },
    },
    orderBy: [{ versionNumber: "desc" }],
    include: {
      metricDefinitions: {
        where: { isActive: true, role: { code: "DEVELOPER" } },
        orderBy: [{ weight: "desc" }],
        include: { role: { select: { id: true, code: true, name: true } } },
      },
    },
  });
}

export async function findReportingPeriods(db: DbClientLike) {
  return db.reportingPeriod.findMany({
    orderBy: [{ startDate: "desc" }],
  });
}

export async function findKpiResults(
  db: DbClientLike,
  filters: {
    employeeId?: string;
    periodId?: string;
    latestOnly?: boolean;
  } = {},
): Promise<KpiResultRecord[]> {
  return db.employeeKpiResult.findMany({
    where: {
      ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
      ...(filters.periodId ? { periodId: filters.periodId } : {}),
      ...(filters.latestOnly ? { isLatest: true } : {}),
    },
    select: KPI_RESULT_SELECT,
    orderBy: [{ period: { startDate: "desc" } }, { calculatedAt: "desc" }],
  });
}

export async function findKpiResultById(
  db: DbClientLike,
  kpiResultId: string,
): Promise<KpiResultRecord | null> {
  return db.employeeKpiResult.findUnique({
    where: { id: kpiResultId },
    select: KPI_RESULT_SELECT,
  });
}

export async function findActiveDeveloperEmployees(db: DbClientLike) {
  return db.employee.findMany({
    where: {
      isActive: true,
      user: {
        isActive: true,
        userRoles: {
          some: { role: { code: "DEVELOPER" } },
        },
      },
    },
    orderBy: [{ user: { name: "asc" } }],
    select: {
      id: true,
      designation: true,
      department: { select: { name: true } },
      user: { select: { id: true, name: true, email: true } },
    },
  });
}
