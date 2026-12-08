"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PlusIcon } from "lucide-react";
import { QueryFormDialog } from "@/components/forms/query-form";
import { PageContainer } from "@/components/layout/page-container";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CLIENT_QUERIES,
  getClientById,
  getMemberById,
  type ClientQuery,
  type QueryStatus,
} from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

const STATUS_FILTERS: ("All" | QueryStatus)[] = [
  "All",
  "New",
  "Assigned",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Negotiation",
  "Won",
  "Lost",
];

export default function ClientQueriesPage() {
  const router = useRouter();
  const { capabilities } = useRolePreview();
  const [queries, setQueries] = useState<ClientQuery[]>(CLIENT_QUERIES);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | QueryStatus>("All");
  const [createOpen, setCreateOpen] = useState(false);

  const filteredQueries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queries.filter((item) => {
      if (statusFilter !== "All" && item.status !== statusFilter) return false;
      if (!q) return true;
      const client = getClientById(item.clientId);
      return (
        item.queryCode.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.contactName.toLowerCase().includes(q) ||
        (client?.companyName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [queries, search, statusFilter]);

  const columns: DataTableColumn<ClientQuery>[] = [
    {
      key: "queryCode",
      header: "Query ID",
      sortValue: (row) => row.queryCode,
      cell: (row) => (
        <Link
          href={`/sales/queries/${row.id}`}
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {row.queryCode}
        </Link>
      ),
    },
    {
      key: "client",
      header: "Client & Subject",
      sortValue: (row) => getClientById(row.clientId)?.companyName ?? "",
      cell: (row) => {
        const client = getClientById(row.clientId);
        return (
          <div className="min-w-[180px]">
            <div className="font-medium text-foreground">{client?.companyName}</div>
            <div className="line-clamp-1 text-xs text-muted-foreground">{row.subject}</div>
          </div>
        );
      },
    },
    {
      key: "contact",
      header: "Contact",
      cell: (row) => <span className="text-xs">{row.contactName}</span>,
    },
    {
      key: "service",
      header: "Services",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.services.slice(0, 2).map((srv) => (
            <Badge key={srv} variant="secondary" className="text-[10px]">
              {srv}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "leadSource",
      header: "Lead Source",
      sortValue: (row) => row.leadSource,
      cell: (row) => <span className="text-xs text-muted-foreground">{row.leadSource}</span>,
    },
    {
      key: "budget",
      header: "Est. Budget",
      sortValue: (row) => row.estimatedBudget,
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(row.estimatedBudget, row.currency)}
        </span>
      ),
    },
    {
      key: "assignee",
      header: "Sales Member",
      cell: (row) => {
        const member = row.assignedSalesMemberId
          ? getMemberById(row.assignedSalesMemberId)
          : undefined;
        return <span className="text-xs">{member?.name ?? "Unassigned"}</span>;
      },
    },
    {
      key: "receivedAt",
      header: "Received",
      sortValue: (row) => row.receivedAt,
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.receivedAt)}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "lastActivity",
      header: "Last Activity",
      sortValue: (row) => row.lastActivityAt,
      cell: (row) => (
        <span className="text-xs text-muted-foreground">{formatDate(row.lastActivityAt)}</span>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Client Queries"
        description="Track inbound leads, sales member assignments, discovery qualification, and conversion readiness."
        actions={
          capabilities.canCreateQuery ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <PlusIcon className="mr-1.5 size-4" />
              Create Query
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled
              title="Only Sales & Admin roles can create client queries"
            >
              Create Query (Sales Only)
            </Button>
          )
        }
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search query ID, client, subject..."
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => v && setStatusFilter(v as "All" | QueryStatus)}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Status filter" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTERS.map((st) => (
              <SelectItem key={st} value={st}>
                {st === "All" ? "All Statuses" : st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      <DataTable
        data={filteredQueries}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/sales/queries/${row.id}`)}
      />

      <QueryFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSave={(newQuery) => setQueries((prev) => [newQuery, ...prev])}
      />
    </PageContainer>
  );
}
