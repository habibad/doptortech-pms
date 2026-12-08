"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { PROJECT_TASKS, PROJECTS, type AgencyMember } from "@/data";

export function MemberTable({ members }: { members: AgencyMember[] }) {
  const router = useRouter();

  const columns: DataTableColumn<AgencyMember>[] = [
    {
      key: "name",
      header: "Member",
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="flex items-center gap-2.5">
          <UserAvatar member={row} size="sm" />
          <div>
            <Link
              href={`/members/${row.id}`}
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-foreground hover:text-primary"
            >
              {row.name}
            </Link>
            <div className="text-xs text-muted-foreground">{row.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: "designation",
      header: "Designation",
      cell: (row) => <span className="text-xs">{row.designation}</span>,
    },
    {
      key: "department",
      header: "Department",
      sortValue: (row) => row.department,
      cell: (row) => <span className="text-xs">{row.department}</span>,
    },
    {
      key: "roles",
      header: "Assigned Roles",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.assignedRoles.map((role) => (
            <Badge key={role} variant="secondary" className="text-[10px]">
              {role}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "employmentType",
      header: "Employment",
      cell: (row) => <span className="text-xs text-muted-foreground">{row.employmentType}</span>,
    },
    {
      key: "activeProjects",
      header: "Active Projects",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {
            PROJECTS.filter(
              (p) =>
                !["Delivered", "Cancelled"].includes(p.status) &&
                (p.projectAssignerId === row.id ||
                  p.projectManagerId === row.id ||
                  p.salesManagerId === row.id ||
                  p.salesMemberId === row.id ||
                  p.primaryDeveloperId === row.id ||
                  p.secondaryDeveloperId === row.id ||
                  p.additionalDeveloperIds.includes(row.id)),
            ).length
          }
        </span>
      ),
    },
    {
      key: "assignedTasks",
      header: "Assigned Tasks",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {PROJECT_TASKS.filter((t) => t.assigneeIds.includes(row.id)).length}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.accountStatus} />,
    },
  ];

  return (
    <DataTable
      data={members}
      columns={columns}
      getRowId={(row) => row.id}
      onRowClick={(row) => router.push(`/members/${row.id}`)}
    />
  );
}
