"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DELIVERABLES,
  getMemberById,
  getProjectById,
  getTaskById,
  type Deliverable,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default function DeliverablesPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DELIVERABLES.filter((d) => {
      if (statusFilter !== "All" && d.status !== statusFilter) return false;
      if (!q) return true;
      return d.deliverableCode.toLowerCase().includes(q) || d.title.toLowerCase().includes(q);
    });
  }, [search, statusFilter]);

  const columns: DataTableColumn<Deliverable>[] = [
    {
      key: "code",
      header: "Deliverable",
      cell: (row) => (
        <div>
          <Link
            href={`/deliverables/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-primary hover:underline"
          >
            {row.deliverableCode}
          </Link>
          <div className="font-medium">{row.title}</div>
        </div>
      ),
    },
    {
      key: "project",
      header: "Project & Task",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        const task = getTaskById(row.taskId);
        return (
          <div className="text-xs">
            <div className="font-mono font-medium">{prj?.projectCode}</div>
            <div className="text-muted-foreground">{task?.taskCode}</div>
          </div>
        );
      },
    },
    {
      key: "submittedBy",
      header: "Submitted By",
      cell: (row) => <span className="text-xs">{getMemberById(row.submittedById)?.name}</span>,
    },
    {
      key: "version",
      header: "Version",
      cell: (row) => <Badge variant="outline">v{row.versionNumber}</Badge>,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.submittedAt)}</span>,
    },
    {
      key: "status",
      header: "Review Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "reviewer",
      header: "Reviewer",
      cell: (row) => <span className="text-xs">{getMemberById(row.reviewerId)?.name}</span>,
    },
    {
      key: "clientSignoff",
      header: "Client Delivery",
      cell: (row) => (
        <Badge variant={row.clientDeliveryConfirmed ? "default" : "secondary"} className="text-[10px]">
          {row.clientDeliveryConfirmed ? "Confirmed" : "Pending Client"}
        </Badge>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Deliverables & Reviews"
        description="Versioned deliverable submissions separating internal review approval from final client delivery confirmation."
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search deliverable code or name..." />
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Review States</SelectItem>
            {["Submitted", "Under Review", "Revision Required", "Approved"].map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/deliverables/${row.id}`)}
      />
    </PageContainer>
  );
}
