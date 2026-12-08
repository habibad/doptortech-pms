"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRightIcon, HomeIcon } from "lucide-react";
import { Fragment } from "react";

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  sales: "Sales & CRM",
  queries: "Client Queries",
  clients: "Clients",
  activities: "Sales Activities",
  proposals: "Proposals",
  deals: "Deals",
  projects: "Projects",
  launches: "Project Launches",
  "my-projects": "My Assigned Projects",
  timeline: "Activity Timeline",
  tasks: "Tasks & Issues",
  calendar: "Calendar",
  milestones: "Milestones",
  deliverables: "Deliverables & Reviews",
  teams: "Teams",
  members: "Members",
  assignments: "Assignment Overview",
  communications: "Client Interactions",
  "sales-updates": "Sales Updates",
  "developer-updates": "Developer Updates",
  handovers: "Shift Handovers",
  performance: "Performance",
  kpis: "KPI Overview",
  history: "Performance History",
  cancellations: "Cancellations",
  allocations: "Responsibility Allocation",
  refunds: "Refund Tracking",
  reports: "Reports",
  monthly: "Monthly Reports",
  sales_report: "Sales Reports",
  employees: "Employee Reports",
  notifications: "Notifications",
  "audit-logs": "Audit Logs",
  settings: "Settings",
  users: "User Management",
  roles: "Roles & Permissions",
  permissions: "Permissions",
};

function formatSegment(segment: string): string {
  if (SEGMENT_LABELS[segment]) {
    return SEGMENT_LABELS[segment];
  }
  if (segment.includes("-")) {
    return segment.toUpperCase();
  }
  return segment.charAt(0).toUpperCase() + segment.slice(1);
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-sm md:flex">
      <Link
        href="/dashboard"
        className="flex items-center text-muted-foreground transition-colors hover:text-foreground"
        aria-label="Dashboard home"
      >
        <HomeIcon className="size-3.5" />
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const isLast = index === segments.length - 1;
        const label = formatSegment(segment);

        return (
          <Fragment key={href}>
            <ChevronRightIcon className="size-3.5 text-muted-foreground/60" aria-hidden="true" />
            {isLast ? (
              <span className="max-w-[200px] truncate font-medium text-foreground">{label}</span>
            ) : (
              <Link
                href={href}
                className="max-w-[160px] truncate text-muted-foreground transition-colors hover:text-foreground"
              >
                {label}
              </Link>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
