"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightIcon, RocketIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DEALS, PROPOSALS, getClientById, type Deal } from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function DealsPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");

  const filtered = DEALS.filter((deal) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const client = getClientById(deal.clientId);
    return (
      deal.dealCode.toLowerCase().includes(q) ||
      (client?.companyName.toLowerCase().includes(q) ?? false)
    );
  });

  const columns: DataTableColumn<Deal>[] = [
    {
      key: "dealCode",
      header: "Deal Code",
      sortValue: (row) => row.dealCode,
      cell: (row) => (
        <Link
          href={`/sales/deals/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.dealCode}
        </Link>
      ),
    },
    {
      key: "client",
      header: "Client",
      cell: (row) => <span className="font-medium">{getClientById(row.clientId)?.companyName}</span>,
    },
    {
      key: "budget",
      header: "Confirmed Budget",
      sortValue: (row) => row.confirmedBudget,
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.confirmedBudget, row.currency)}
        </span>
      ),
    },
    {
      key: "services",
      header: "Agreed Services",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.agreedServices.map((s) => (
            <Badge key={s} variant="secondary" className="text-[10px]">
              {s}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "proposal",
      header: "Accepted Proposal",
      cell: (row) => {
        const prp = PROPOSALS.find((p) => p.id === row.acceptedProposalId);
        return <span className="font-mono text-xs">{prp?.proposalCode ?? "—"}</span>;
      },
    },
    {
      key: "confirmedAt",
      header: "Confirmed Date",
      sortValue: (row) => row.confirmedAt,
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.confirmedAt)}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "action",
      header: "Workflow",
      cell: (row) =>
        row.status === "Confirmed" ? (
          <Button
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/projects/launches?dealId=${row.id}`);
            }}
          >
            <RocketIcon className="mr-1 size-3" />
            Launch Project
          </Button>
        ) : row.projectId ? (
          <Link
            href={`/projects/${row.projectId}`}
            onClick={(e) => e.stopPropagation()}
            className="text-xs font-medium text-primary hover:underline"
          >
            Open Project →
          </Link>
        ) : null,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Confirmed Deals"
        description="Hand-off stage converting accepted proposals into launched agency projects."
      />

      {/* Workflow Stage Banner */}
      <Card className="bg-muted/30">
        <CardContent className="flex flex-wrap items-center gap-3 p-3 text-xs">
          <Badge variant="outline">Workflow Stage</Badge>
          <span className="font-medium">Won Query</span>
          <ArrowRightIcon className="size-3.5 text-muted-foreground" />
          <span className="font-semibold text-primary">Confirmed Deal</span>
          <ArrowRightIcon className="size-3.5 text-muted-foreground" />
          <span className="font-medium">Project Launch (Assigner assigns PM & Sales Manager)</span>
        </CardContent>
      </Card>

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search deal code or client..." />
      </FilterToolbar>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/sales/deals/${row.id}`)}
      />
    </PageContainer>
  );
}
