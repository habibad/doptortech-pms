import "dotenv/config";
import { RoleCode, KpiFormulaStatus } from "../src/generated/prisma/client";
import { requireDatabaseUrl } from "../src/lib/env";
import { createPrismaClient } from "../src/server/database/prisma-client";

const ROLES: { code: RoleCode; name: string; description: string }[] = [
  {
    code: RoleCode.ADMIN_CEO,
    name: "Admin / CEO",
    description: "Full system visibility, cancellation & responsibility approvals, KPI and monthly reports.",
  },
  {
    code: RoleCode.PROJECT_ASSIGNER,
    name: "Project Assigner",
    description: "Launches confirmed deals as projects and assigns Project Manager & Sales Manager.",
  },
  {
    code: RoleCode.PROJECT_MANAGER,
    name: "Project Manager",
    description: "Assigns Primary, Secondary, and Additional Developers; manages milestones & tasks.",
  },
  {
    code: RoleCode.SALES_MANAGER,
    name: "Sales Manager",
    description: "Assigns dedicated Sales Members and verifies initial Client Sales Briefs.",
  },
  {
    code: RoleCode.SALES_MEMBER,
    name: "Sales Member",
    description: "Views all projects, records client interactions & sales updates, submits shift handovers.",
  },
  {
    code: RoleCode.DEVELOPER,
    name: "Developer",
    description: "Executes assigned tasks, submits technical updates, reports blockers, and submits deliverables.",
  },
];

const PERMISSIONS: { code: string; module: string; action: string }[] = [
  { code: "queries:create", module: "queries", action: "create" },
  { code: "queries:read", module: "queries", action: "read" },
  { code: "queries:assign", module: "queries", action: "assign" },
  { code: "projects:launch", module: "projects", action: "launch" },
  { code: "projects:read_all", module: "projects", action: "read_all" },
  { code: "projects:assign_managers", module: "projects", action: "assign_managers" },
  { code: "projects:assign_developers", module: "projects", action: "assign_developers" },
  { code: "projects:assign_sales_member", module: "projects", action: "assign_sales_member" },
  { code: "projects:verify_sales_brief", module: "projects", action: "verify_sales_brief" },
  { code: "projects:confirm_delivery", module: "projects", action: "confirm_delivery" },
  { code: "tasks:manage", module: "tasks", action: "manage" },
  { code: "deliverables:submit", module: "deliverables", action: "submit" },
  { code: "deliverables:review", module: "deliverables", action: "review" },
  { code: "handovers:submit", module: "handovers", action: "submit" },
  { code: "cancellations:approve", module: "cancellations", action: "approve" },
  { code: "refunds:process", module: "refunds", action: "process" },
  { code: "reports:publish", module: "reports", action: "publish" },
  { code: "audit:read", module: "audit", action: "read" },
  { code: "system:manage", module: "system", action: "manage" },
];

const ROLE_PERMISSION_MAP: Record<RoleCode, string[]> = {
  ADMIN_CEO: PERMISSIONS.map((p) => p.code),
  PROJECT_ASSIGNER: [
    "queries:read",
    "projects:launch",
    "projects:read_all",
    "projects:assign_managers",
  ],
  PROJECT_MANAGER: [
    "projects:read_all",
    "projects:assign_developers",
    "projects:confirm_delivery",
    "tasks:manage",
    "deliverables:review",
  ],
  SALES_MANAGER: [
    "queries:create",
    "queries:read",
    "queries:assign",
    "projects:read_all",
    "projects:assign_sales_member",
    "projects:verify_sales_brief",
    "handovers:submit",
  ],
  SALES_MEMBER: ["queries:create", "queries:read", "projects:read_all", "handovers:submit"],
  DEVELOPER: ["deliverables:submit"],
};

const DEPARTMENTS = [
  "Executive",
  "Project Delivery",
  "Sales & Growth",
  "Engineering",
];

const SERVICES = [
  { name: "Web Application", description: "Full-stack Next.js and SaaS web platforms." },
  { name: "UI/UX Design", description: "Design systems, prototyping, and accessibility audits." },
  { name: "API Integration", description: "Third-party webhooks, ERP, and payment integrations." },
  { name: "Cloud & DevOps", description: "CI/CD pipelines, monitoring, and database hardening." },
  { name: "Data Visualization", description: "Executive analytics dashboards and reporting packs." },
  { name: "Mobile App", description: "iOS and Android companion applications." },
];

const LEAD_SOURCES = [
  "Inbound Web",
  "Website",
  "Clutch",
  "Referral",
  "LinkedIn",
  "Upwork",
  "Fiverr",
  "Direct B2B",
];

const TASK_STATUSES = [
  { code: "TODO", name: "To Do", progressPercent: 0, displayOrder: 1 },
  { code: "IN_PROGRESS", name: "In Progress", progressPercent: 50, displayOrder: 2 },
  {
    code: "SUBMITTED_UNDER_REVIEW",
    name: "Submitted / Under Review",
    progressPercent: 85,
    displayOrder: 3,
  },
  { code: "REVISION_REQUIRED", name: "Revision Required", progressPercent: 65, displayOrder: 4 },
  { code: "APPROVED_COMPLETED", name: "Approved / Completed", progressPercent: 100, displayOrder: 5 },
  { code: "BLOCKED", name: "Blocked", progressPercent: 40, displayOrder: 6 },
];

const CANCELLATION_REASONS = [
  { reasonCode: "CLIENT_STRATEGY_PIVOT", reasonName: "Client Strategy / Acquisition Pivot" },
  { reasonCode: "CLIENT_BUDGET_FREEZE", reasonName: "Client Budget Freeze or Restructuring" },
  { reasonCode: "SCOPE_DISAGREEMENT", reasonName: "Unresolved Scope or Timeline Disagreement" },
  { reasonCode: "DELIVERY_DELAY", reasonName: "Critical Delivery Delay" },
  { reasonCode: "MUTUAL_TERMINATION", reasonName: "Mutual Termination Agreement" },
];

async function main(): Promise<void> {
  const databaseUrl = requireDatabaseUrl();
  const prisma = createPrismaClient(databaseUrl);

  try {
    // 1. Seed Roles (excluding Developer Manager per mandatory business rules)
    const roleRecords = new Map<RoleCode, string>();
    for (const role of ROLES) {
      const saved = await prisma.role.upsert({
        where: { code: role.code },
        update: { name: role.name, description: role.description },
        create: role,
      });
      roleRecords.set(role.code, saved.id);
    }

    // 2. Seed Permissions & RolePermission matrix
    const permissionRecords = new Map<string, string>();
    for (const perm of PERMISSIONS) {
      const saved = await prisma.permission.upsert({
        where: { code: perm.code },
        update: { module: perm.module, action: perm.action },
        create: perm,
      });
      permissionRecords.set(perm.code, saved.id);
    }

    const rolePermissionPairs: { roleId: string; permissionId: string }[] = [];
    for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSION_MAP) as [
      RoleCode,
      string[],
    ][]) {
      const roleId = roleRecords.get(roleCode);
      if (!roleId) continue;
      for (const permCode of permCodes) {
        const permissionId = permissionRecords.get(permCode);
        if (permissionId) {
          rolePermissionPairs.push({ roleId, permissionId });
        }
      }
    }
    await prisma.rolePermission.createMany({
      data: rolePermissionPairs,
      skipDuplicates: true,
    });

    // 3. Seed Departments
    const departmentRecords = new Map<string, string>();
    for (const name of DEPARTMENTS) {
      const saved = await prisma.department.upsert({
        where: { name },
        update: { isActive: true },
        create: { name, isActive: true },
      });
      departmentRecords.set(name, saved.id);
    }

    // 4. Seed Services, Lead Sources, Task Statuses, Cancellation Reasons
    for (const service of SERVICES) {
      await prisma.service.upsert({
        where: { name: service.name },
        update: { description: service.description, isActive: true },
        create: service,
      });
    }

    for (const name of LEAD_SOURCES) {
      await prisma.leadSource.upsert({
        where: { name },
        update: { isActive: true },
        create: { name, isActive: true },
      });
    }

    for (const status of TASK_STATUSES) {
      await prisma.taskStatus.upsert({
        where: { code: status.code },
        update: {
          name: status.name,
          progressPercent: status.progressPercent,
          displayOrder: status.displayOrder,
        },
        create: status,
      });
    }

    for (const reason of CANCELLATION_REASONS) {
      await prisma.cancellationReason.upsert({
        where: { reasonCode: reason.reasonCode },
        update: { reasonName: reason.reasonName, isActive: true },
        create: reason,
      });
    }

    // 5. Seed Approved Developer KPI Formula v1 (ACTIVE)
    // Weights strictly total 100%: 40% + 25% + 20% + 15%. No QA Pass Rate metric.
    const devFormula = await prisma.kpiFormulaVersion.upsert({
      where: {
        versionName_versionNumber: {
          versionName: "Developer Approved KPI Formula",
          versionNumber: 1,
        },
      },
      update: { status: KpiFormulaStatus.ACTIVE },
      create: {
        versionName: "Developer Approved KPI Formula",
        versionNumber: 1,
        effectiveFrom: new Date("2026-01-01T00:00:00Z"),
        status: KpiFormulaStatus.ACTIVE,
      },
    });

    const developerRoleId = roleRecords.get(RoleCode.DEVELOPER);
    if (developerRoleId) {
      const devMetrics = [
        {
          metricCode: "APPROVED_DELIVERABLE_COMPLETION",
          metricName: "Approved Deliverable Completion",
          weight: 40,
          calculationDescription:
            "Ratio of approved deliverables against scheduled deliverable commitments.",
        },
        {
          metricCode: "ONTIME_TASK_COMPLETION",
          metricName: "On-time Task Completion",
          weight: 25,
          calculationDescription:
            "Weighted percentage of assigned leaf tasks completed on or before deadline.",
        },
        {
          metricCode: "REVISION_REWORK_SCORE",
          metricName: "Revision / Rework Score",
          weight: 20,
          calculationDescription:
            "Inverse rework penalty score derived from deliverable revision rounds.",
        },
        {
          metricCode: "CANCELLATION_IMPACT",
          metricName: "Responsibility-based Cancellation Impact",
          weight: 15,
          calculationDescription:
            "Deduction-adjusted impact score from Admin-approved cancellation allocations.",
        },
      ];

      for (const metric of devMetrics) {
        await prisma.kpiMetricDefinition.upsert({
          where: {
            formulaVersionId_roleId_metricCode: {
              formulaVersionId: devFormula.id,
              roleId: developerRoleId,
              metricCode: metric.metricCode,
            },
          },
          update: {
            metricName: metric.metricName,
            weight: metric.weight,
            calculationDescription: metric.calculationDescription,
            isActive: true,
          },
          create: {
            formulaVersionId: devFormula.id,
            roleId: developerRoleId,
            ...metric,
          },
        });
      }
    }

    // 6. Seed Configurable Draft/Not-Configured Formulas for PM, Sales Manager & Sales Member
    const provisionalFormulas: {
      roleCode: RoleCode;
      versionName: string;
      status: KpiFormulaStatus;
      metricCode: string;
      metricName: string;
      description: string;
    }[] = [
      {
        roleCode: RoleCode.PROJECT_MANAGER,
        versionName: "Project Manager KPI Formula (Draft)",
        status: KpiFormulaStatus.NOT_CONFIGURED,
        metricCode: "PM_MILESTONE_ADHERENCE",
        metricName: "Milestone On-Time Adherence (Configurable)",
        description: "Provisional placeholder — weights must be approved before publishing scores.",
      },
      {
        roleCode: RoleCode.SALES_MANAGER,
        versionName: "Sales Manager KPI Formula (Draft)",
        status: KpiFormulaStatus.NOT_CONFIGURED,
        metricCode: "SM_BRIEF_COMPLETENESS",
        metricName: "Initial Sales Brief Verification Rate (Configurable)",
        description: "Provisional placeholder — weights must be approved before publishing scores.",
      },
      {
        roleCode: RoleCode.SALES_MEMBER,
        versionName: "Sales Member KPI Formula (Draft)",
        status: KpiFormulaStatus.NOT_CONFIGURED,
        metricCode: "SALES_HANDOVER_SLA",
        metricName: "Shift Handover & Follow-up Compliance (Configurable)",
        description: "Provisional placeholder — weights must be approved before publishing scores.",
      },
    ];

    for (const item of provisionalFormulas) {
      const roleId = roleRecords.get(item.roleCode);
      if (!roleId) continue;

      const formula = await prisma.kpiFormulaVersion.upsert({
        where: {
          versionName_versionNumber: {
            versionName: item.versionName,
            versionNumber: 1,
          },
        },
        update: { status: item.status },
        create: {
          versionName: item.versionName,
          versionNumber: 1,
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
          status: item.status,
        },
      });

      await prisma.kpiMetricDefinition.upsert({
        where: {
          formulaVersionId_roleId_metricCode: {
            formulaVersionId: formula.id,
            roleId,
            metricCode: item.metricCode,
          },
        },
        update: {
          metricName: item.metricName,
          weight: null,
          calculationDescription: item.description,
          isActive: false,
        },
        create: {
          formulaVersionId: formula.id,
          roleId,
          metricCode: item.metricCode,
          metricName: item.metricName,
          weight: null,
          calculationDescription: item.description,
          isActive: false,
        },
      });
    }

    // 7. Optional Demo Dataset (strictly gated by SEED_DEMO_DATA=true; never sets live passwords)
    if (process.env.SEED_DEMO_DATA === "true") {
      const demoOrgSeed = [
        {
          email: "anik.rahman@doptortech.demo",
          name: "Anik Rahman",
          role: RoleCode.ADMIN_CEO,
          dept: "Executive",
          designation: "Chief Executive Officer",
        },
        {
          email: "masrafee.hasan@doptortech.demo",
          name: "Masrafee Hasan",
          role: RoleCode.PROJECT_ASSIGNER,
          dept: "Project Delivery",
          designation: "Head of Delivery & Project Assigner",
        },
        {
          email: "tanvir.ahmed@doptortech.demo",
          name: "Tanvir Ahmed",
          role: RoleCode.PROJECT_MANAGER,
          dept: "Project Delivery",
          designation: "Senior Project Manager",
        },
        {
          email: "nabila.islam@doptortech.demo",
          name: "Nabila Islam",
          role: RoleCode.SALES_MANAGER,
          dept: "Sales & Growth",
          designation: "Sales Manager",
        },
        {
          email: "sarah.ahmed@doptortech.demo",
          name: "Sarah Ahmed",
          role: RoleCode.SALES_MEMBER,
          dept: "Sales & Growth",
          designation: "Senior Sales Executive",
        },
        {
          email: "fahim.rahman@doptortech.demo",
          name: "Fahim Rahman",
          role: RoleCode.DEVELOPER,
          dept: "Engineering",
          designation: "Lead Full Stack Developer",
        },
      ];

      for (const person of demoOrgSeed) {
        const deptId = departmentRecords.get(person.dept)!;
        const roleId = roleRecords.get(person.role)!;

        const user = await prisma.user.upsert({
          where: { email: person.email },
          update: { name: person.name, isActive: true },
          create: {
            email: person.email,
            name: person.name,
            // Non-login sentinel placeholder; real passwords are never hardcoded in seed scripts.
            passwordHash: "DEMO_LOGIN_DISABLED_SET_VIA_ADMIN_RESET",
            isActive: true,
          },
        });

        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: user.id, roleId } },
          update: {},
          create: { userId: user.id, roleId },
        });

        await prisma.employee.upsert({
          where: { userId: user.id },
          update: {
            departmentId: deptId,
            designation: person.designation,
            isActive: true,
          },
          create: {
            userId: user.id,
            departmentId: deptId,
            designation: person.designation,
            joinedAt: new Date("2024-01-15"),
            isActive: true,
          },
        });
      }
      console.info("[seed] Optional demo dataset seeded (SEED_DEMO_DATA=true).");
    }

    console.info("[seed] Baseline RBAC, lookup tables, and KPI formulas seeded idempotently.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[seed] Seed script failed:",
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
