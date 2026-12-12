import type { PreviewRole } from "@/data";
import { PERMISSION_CODES, type PermissionCode } from "@/modules/auth";

export interface NavItem {
  title: string;
  href: string;
  roles?: PreviewRole[];
  requiredPermission?: PermissionCode;
  requiredAnyPermissions?: readonly PermissionCode[];
}

export interface NavGroup {
  id: string;
  label: string;
  iconName:
    | "LayoutDashboard"
    | "Briefcase"
    | "FolderKanban"
    | "CheckSquare"
    | "Users"
    | "MessageSquare"
    | "TrendingUp"
    | "CircleDollarSign"
    | "BarChart3"
    | "Settings";
  items: NavItem[];
}

export interface RoleCapability {
  role: PreviewRole;
  label: string;
  shortLabel: string;
  demoMemberId: string;
  summary: string;
  canLaunchProject: boolean;
  canAssignPmSm: boolean;
  canAssignDevelopers: boolean;
  canAssignSalesMember: boolean;
  canCreateQuery: boolean;
  canManageMilestonesTasks: boolean;
  canSubmitHandover: boolean;
  canSubmitDeliverable: boolean;
  canApproveCancellation: boolean;
  canManageSystem: boolean;
}

export const ROLE_PREVIEW_CONFIG: Record<PreviewRole, RoleCapability> = {
  ADMIN_CEO: {
    role: "ADMIN_CEO",
    label: "Admin / CEO",
    shortLabel: "Admin / CEO",
    demoMemberId: "emp-anik",
    summary: "Full agency visibility, cancellation & allocation approvals, KPI & monthly reports.",
    canLaunchProject: true,
    canAssignPmSm: true,
    canAssignDevelopers: true,
    canAssignSalesMember: true,
    canCreateQuery: true,
    canManageMilestonesTasks: true,
    canSubmitHandover: true,
    canSubmitDeliverable: false,
    canApproveCancellation: true,
    canManageSystem: true,
  },
  PROJECT_ASSIGNER: {
    role: "PROJECT_ASSIGNER",
    label: "Project Assigner",
    shortLabel: "Assigner",
    demoMemberId: "emp-masrafee",
    summary:
      "Launches confirmed deals as projects and assigns Project Manager & Sales Manager (cannot assign Developers).",
    canLaunchProject: true,
    canAssignPmSm: true,
    canAssignDevelopers: false,
    canAssignSalesMember: false,
    canCreateQuery: false,
    canManageMilestonesTasks: false,
    canSubmitHandover: false,
    canSubmitDeliverable: false,
    canApproveCancellation: false,
    canManageSystem: false,
  },
  PROJECT_MANAGER: {
    role: "PROJECT_MANAGER",
    label: "Project Manager",
    shortLabel: "PM",
    demoMemberId: "emp-tanvir",
    summary:
      "Assigns Primary, Secondary & Additional Developers, manages milestones/tasks, and reviews deliverables.",
    canLaunchProject: false,
    canAssignPmSm: false,
    canAssignDevelopers: true,
    canAssignSalesMember: false,
    canCreateQuery: false,
    canManageMilestonesTasks: true,
    canSubmitHandover: false,
    canSubmitDeliverable: false,
    canApproveCancellation: false,
    canManageSystem: false,
  },
  SALES_MANAGER: {
    role: "SALES_MANAGER",
    label: "Sales Manager",
    shortLabel: "Sales Mgr",
    demoMemberId: "emp-nabila",
    summary:
      "Assigns dedicated Sales Members, verifies initial Client Sales Briefs, and monitors client follow-ups.",
    canLaunchProject: false,
    canAssignPmSm: false,
    canAssignDevelopers: false,
    canAssignSalesMember: true,
    canCreateQuery: true,
    canManageMilestonesTasks: false,
    canSubmitHandover: true,
    canSubmitDeliverable: false,
    canApproveCancellation: false,
    canManageSystem: false,
  },
  SALES_MEMBER: {
    role: "SALES_MEMBER",
    label: "Sales Member",
    shortLabel: "Sales",
    demoMemberId: "emp-sarah",
    summary:
      "Views all projects, records client interactions & sales updates, and submits mandatory shift handovers.",
    canLaunchProject: false,
    canAssignPmSm: false,
    canAssignDevelopers: false,
    canAssignSalesMember: false,
    canCreateQuery: true,
    canManageMilestonesTasks: false,
    canSubmitHandover: true,
    canSubmitDeliverable: false,
    canApproveCancellation: false,
    canManageSystem: false,
  },
  DEVELOPER: {
    role: "DEVELOPER",
    label: "Developer",
    shortLabel: "Developer",
    demoMemberId: "emp-fahim",
    summary:
      "Works on assigned projects & tasks, posts technical updates/blockers, and submits deliverables (cannot assign Developers).",
    canLaunchProject: false,
    canAssignPmSm: false,
    canAssignDevelopers: false,
    canAssignSalesMember: false,
    canCreateQuery: false,
    canManageMilestonesTasks: false,
    canSubmitHandover: false,
    canSubmitDeliverable: true,
    canApproveCancellation: false,
    canManageSystem: false,
  },
};

const ALL_ROLES: PreviewRole[] = [
  "ADMIN_CEO",
  "PROJECT_ASSIGNER",
  "PROJECT_MANAGER",
  "SALES_MANAGER",
  "SALES_MEMBER",
  "DEVELOPER",
];

export const SIDEBAR_NAVIGATION: NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    iconName: "LayoutDashboard",
    items: [{ title: "Dashboard", href: "/dashboard", roles: ALL_ROLES }],
  },
  {
    id: "sales-crm",
    label: "Sales & CRM",
    iconName: "Briefcase",
    items: [
      {
        title: "Client Queries",
        href: "/sales/queries",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.QUERIES_READ,
      },
      {
        title: "Clients",
        href: "/clients",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.PROJECTS_READ_ALL,
      },
      {
        title: "Sales Activities",
        href: "/sales/activities",
        roles: ["ADMIN_CEO", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.QUERIES_CREATE,
      },
      {
        title: "Proposals",
        href: "/sales/proposals",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.QUERIES_READ,
      },
      {
        title: "Deals",
        href: "/sales/deals",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.QUERIES_READ,
      },
    ],
  },
  {
    id: "projects",
    label: "Project Management",
    iconName: "FolderKanban",
    items: [
      {
        title: "All Projects",
        href: "/projects",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.PROJECTS_READ_ALL,
      },
      {
        title: "Project Launches",
        href: "/projects/launches",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER"],
        requiredPermission: PERMISSION_CODES.PROJECTS_LAUNCH,
      },
      { title: "My Assigned Projects", href: "/projects/my-projects", roles: ALL_ROLES },
      { title: "Project Activity Timeline", href: "/projects/timeline", roles: ALL_ROLES },
    ],
  },
  {
    id: "work",
    label: "Work Management",
    iconName: "CheckSquare",
    items: [
      { title: "Tasks & Issues", href: "/tasks", roles: ALL_ROLES },
      {
        title: "Milestones",
        href: "/milestones",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER", "DEVELOPER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.TASKS_MANAGE,
          PERMISSION_CODES.PROJECTS_READ_ALL,
          PERMISSION_CODES.DELIVERABLES_SUBMIT,
        ],
      },
      { title: "Task Calendar", href: "/tasks/calendar", roles: ALL_ROLES },
      {
        title: "Deliverables & Reviews",
        href: "/deliverables",
        roles: ["ADMIN_CEO", "PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER", "DEVELOPER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.DELIVERABLES_SUBMIT,
          PERMISSION_CODES.DELIVERABLES_REVIEW,
          PERMISSION_CODES.PROJECTS_READ_ALL,
        ],
      },
    ],
  },
  {
    id: "teams",
    label: "Team Management",
    iconName: "Users",
    items: [
      {
        title: "Teams",
        href: "/teams",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.SYSTEM_MANAGE,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
        ],
      },
      {
        title: "Members",
        href: "/members",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.SYSTEM_MANAGE,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
        ],
      },
      {
        title: "Assignment Overview",
        href: "/assignments",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.SYSTEM_MANAGE,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
          PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
        ],
      },
    ],
  },
  {
    id: "communication",
    label: "Communication",
    iconName: "MessageSquare",
    items: [
      {
        title: "Client Interactions",
        href: "/communications",
        roles: ["ADMIN_CEO", "PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.QUERIES_CREATE,
          PERMISSION_CODES.HANDOVERS_SUBMIT,
          PERMISSION_CODES.TASKS_MANAGE,
          PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
        ],
      },
      {
        title: "Sales Updates",
        href: "/communications/sales-updates",
        roles: ["ADMIN_CEO", "PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.QUERIES_CREATE,
          PERMISSION_CODES.HANDOVERS_SUBMIT,
          PERMISSION_CODES.TASKS_MANAGE,
        ],
      },
      {
        title: "Developer Updates",
        href: "/communications/developer-updates",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "DEVELOPER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.DELIVERABLES_SUBMIT,
          PERMISSION_CODES.TASKS_MANAGE,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
        ],
      },
      {
        title: "Shift Handovers",
        href: "/handovers",
        roles: ["ADMIN_CEO", "SALES_MANAGER", "SALES_MEMBER"],
        requiredPermission: PERMISSION_CODES.HANDOVERS_SUBMIT,
      },
    ],
  },
  {
    id: "performance",
    label: "Performance",
    iconName: "TrendingUp",
    items: [
      { title: "Employee Performance", href: "/performance", roles: ALL_ROLES },
      { title: "KPI Overview", href: "/performance/kpis", roles: ALL_ROLES },
      { title: "Performance History", href: "/performance/history", roles: ALL_ROLES },
    ],
  },
  {
    id: "finance",
    label: "Finance & Cancellation",
    iconName: "CircleDollarSign",
    items: [
      {
        title: "Cancellations",
        href: "/cancellations",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.CANCELLATIONS_APPROVE,
          PERMISSION_CODES.REFUNDS_PROCESS,
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_LAUNCH,
          PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
        ],
      },
      {
        title: "Responsibility Allocation",
        href: "/cancellations/allocations",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.CANCELLATIONS_APPROVE,
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_LAUNCH,
        ],
      },
      {
        title: "Refund Tracking",
        href: "/refunds",
        roles: ["ADMIN_CEO", "SALES_MANAGER"],
        requiredPermission: PERMISSION_CODES.REFUNDS_PROCESS,
      },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    iconName: "BarChart3",
    items: [
      {
        title: "Monthly Reports",
        href: "/reports/monthly",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.REPORTS_PUBLISH,
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
          PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
        ],
      },
      {
        title: "Sales Reports",
        href: "/reports/sales",
        roles: ["ADMIN_CEO", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.REPORTS_PUBLISH,
          PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
        ],
      },
      {
        title: "Project Reports",
        href: "/reports/projects",
        roles: ["ADMIN_CEO", "PROJECT_ASSIGNER", "PROJECT_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.REPORTS_PUBLISH,
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
        ],
      },
      {
        title: "Employee Reports",
        href: "/reports/employees",
        roles: ["ADMIN_CEO", "PROJECT_MANAGER", "SALES_MANAGER"],
        requiredAnyPermissions: [
          PERMISSION_CODES.REPORTS_PUBLISH,
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
        ],
      },
    ],
  },
  {
    id: "system",
    label: "System",
    iconName: "Settings",
    items: [
      { title: "Notifications", href: "/notifications", roles: ALL_ROLES },
      {
        title: "Audit Logs",
        href: "/audit-logs",
        roles: ["ADMIN_CEO"],
        requiredPermission: PERMISSION_CODES.AUDIT_READ,
      },
      {
        title: "User Management",
        href: "/settings/users",
        roles: ["ADMIN_CEO"],
        requiredPermission: PERMISSION_CODES.SYSTEM_MANAGE,
      },
      {
        title: "Roles & Permissions",
        href: "/settings/roles",
        roles: ["ADMIN_CEO"],
        requiredPermission: PERMISSION_CODES.SYSTEM_MANAGE,
      },
      {
        title: "Settings",
        href: "/settings",
        roles: ["ADMIN_CEO"],
        requiredPermission: PERMISSION_CODES.SYSTEM_MANAGE,
      },
    ],
  },
];
