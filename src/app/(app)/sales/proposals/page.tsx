"use client";

import Link from "next/link";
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
import { PROPOSALS, getClientById, getQueryById, type Proposal } from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function ProposalsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PROPOSALS.filter((item) => {
      if (statusFilter !== "All" && item.status !== statusFilter) return false;
      if (!q) return true;
      const client = getClientById(item.clientId);
      return (
        item.proposalCode.toLowerCase().includes(q) ||
        item.scopeSummary.toLowerCase().includes(q) ||
        (client?.companyName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [search, statusFilter]);

  const columns: DataTableColumn<Proposal>[] = [
    {
      key: "code",
      header: "Proposal ID",
      sortValue: (row) => row.proposalCode,
      cell: (row) => <span className="font-mono text-xs font-semibold text-primary">{row.proposalCode}</span>,
    },
    {
      key: "client",
      header: "Client",
      cell: (row) => <span className="font-medium">{getClientById(row.clientId)?.companyName}</span>,
    },
    {
      key: "query",
      header: "Related Query",
      cell: (row) => {
        const qry = getQueryById(row.queryId);
        return qry ? (
          <Link href={`/sales/queries/${qry.id}`} className="font-mono text-xs text-primary hover:underline">
            {qry.queryCode}
          </Link>
        ) : (
          "—"
        );
      },
    },
    {
      key: "services",
      header: "Services",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.services.map((s) => (
            <Badge key={s} variant="secondary" className="text-[10px]">
              {s}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "scope",
      header: "Scope",
      cell: (row) => <p className="max-w-xs line-clamp-2 text-xs text-muted-foreground">{row.scopeSummary}</p>,
    },
    {
      key: "budget",
      header: "Budget",
      sortValue: (row) => row.totalAmount,
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.totalAmount, row.currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "sentAt",
      header: "Sent",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.sentAt ? formatDate(row.sentAt) : "—"}
        </span>
      ),
    },
    {
      key: "acceptedAt",
      header: "Accepted",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.acceptedAt ? formatDate(row.acceptedAt) : "Pending"}
        </span>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Commercial Proposals"
        description="Structured proposals linking qualified client queries to confirmed deals."
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search proposal ID, client..." />
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Statuses</SelectItem>
            {["Draft", "Sent", "Under Review", "Accepted", "Declined"].map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      <DataTable data={filtered} columns={columns} getRowId={(row) => row.id} />
    </PageContainer>
  );
}
