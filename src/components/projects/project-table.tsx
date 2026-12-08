"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { getClientById, getMemberById, type Project } from "@/data";
import { formatDate } from "@/lib/utils";

export function ProjectTable({ projects }: { projects: Project[] }) {
  const router = useRouter();

  const columns: DataTableColumn<Project>[] = [
    {
      key: "projectCode",
      header: "Code",
      sortValue: (row) => row.projectCode,
      cell: (row) => (
        <Link
          href={`/projects/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.projectCode}
        </Link>
      ),
    },
    {
      key: "title",
      header: "Project & Client",
      sortValue: (row) => row.title,
      cell: (row) => (
        <div className="min-w-[200px]">
          <div className="font-medium text-foreground">{row.title}</div>
          <div className="text-xs text-muted-foreground">
            {getClientById(row.clientId)?.companyName}
          </div>
        </div>
      ),
    },
    {
      key: "services",
      header: "Services",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.services.slice(0, 2).map((s) => (
            <Badge key={s} variant="secondary" className="text-[10px]">
              {s}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "pm",
      header: "Project Mgr",
      cell: (row) => (
        <span className="text-xs">{getMemberById(row.projectManagerId)?.name ?? "—"}</span>
      ),
    },
    {
      key: "sm",
      header: "Sales Mgr",
      cell: (row) => (
        <span className="text-xs">{getMemberById(row.salesManagerId)?.name ?? "—"}</span>
      ),
    },
    {
      key: "devs",
      header: "Developers (1° / 2° / Add)",
      cell: (row) => {
        const primary = getMemberById(row.primaryDeveloperId)?.name ?? "—";
        const secondary = row.secondaryDeveloperId
          ? getMemberById(row.secondaryDeveloperId)?.name
          : undefined;
        return (
          <div className="min-w-[160px] text-xs">
            <div className="font-medium text-foreground">1° {primary}</div>
            <div className="text-muted-foreground">
              2° {secondary ?? "—"}
              {row.additionalDeveloperIds.length > 0
                ? ` · +${row.additionalDeveloperIds.length} add.`
                : ""}
            </div>
          </div>
        );
      },
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (row) => row.priority,
      cell: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "progress",
      header: "Progress",
      sortValue: (row) => row.progress,
      cell: (row) => (
        <div className="w-24">
          <ProgressIndicator value={row.progress} />
        </div>
      ),
    },
    {
      key: "deadline",
      header: "Deadline",
      sortValue: (row) => row.deadline,
      cell: (row) => <span className="whitespace-nowrap text-xs">{formatDate(row.deadline)}</span>,
    },
  ];

  return (
    <DataTable
      data={projects}
      columns={columns}
      getRowId={(row) => row.id}
      onRowClick={(row) => router.push(`/projects/${row.id}`)}
    />
  );
}
