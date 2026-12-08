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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AGENCY_CLIENTS, CLIENT_QUERIES, PROJECTS, type AgencyClient } from "@/data";

export default function ClientsListPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return AGENCY_CLIENTS.filter((client) => {
      if (statusFilter !== "All" && client.status !== statusFilter) return false;
      if (!q) return true;
      const primary = client.contacts.find((c) => c.isPrimary) ?? client.contacts[0];
      return (
        client.companyName.toLowerCase().includes(q) ||
        client.country.toLowerCase().includes(q) ||
        (primary?.name.toLowerCase().includes(q) ?? false) ||
        (primary?.email.toLowerCase().includes(q) ?? false)
      );
    });
  }, [search, statusFilter]);

  const columns: DataTableColumn<AgencyClient>[] = [
    {
      key: "company",
      header: "Client / Company",
      sortValue: (row) => row.companyName,
      cell: (row) => (
        <div>
          <Link
            href={`/clients/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-foreground hover:text-primary"
          >
            {row.companyName}
          </Link>
          <div className="text-xs text-muted-foreground">
            {row.industry} · {row.clientType}
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Primary Contact",
      cell: (row) => {
        const primary = row.contacts.find((c) => c.isPrimary) ?? row.contacts[0];
        return <span className="text-xs font-medium">{primary?.name ?? "—"}</span>;
      },
    },
    {
      key: "email",
      header: "Email",
      cell: (row) => {
        const primary = row.contacts.find((c) => c.isPrimary) ?? row.contacts[0];
        return <span className="text-xs text-muted-foreground">{primary?.email ?? "—"}</span>;
      },
    },
    {
      key: "phone",
      header: "Phone",
      cell: (row) => {
        const primary = row.contacts.find((c) => c.isPrimary) ?? row.contacts[0];
        return <span className="text-xs text-muted-foreground">{primary?.phone ?? "—"}</span>;
      },
    },
    {
      key: "country",
      header: "Country",
      sortValue: (row) => row.country,
      cell: (row) => <span className="text-xs">{row.country}</span>,
    },
    {
      key: "queries",
      header: "Total Queries",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {CLIENT_QUERIES.filter((q) => q.clientId === row.id).length}
        </span>
      ),
    },
    {
      key: "projects",
      header: "Active Projects",
      cell: (row) => (
        <span className="font-medium tabular-nums">
          {
            PROJECTS.filter(
              (p) => p.clientId === row.id && !["Delivered", "Cancelled"].includes(p.status),
            ).length
          }
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Clients Directory"
        description="Agency client accounts, primary stakeholders, active engagements, and query history."
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search company, contact, country..."
        />
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Statuses</SelectItem>
            <SelectItem value="Active">Active</SelectItem>
            <SelectItem value="Prospect">Prospect</SelectItem>
            <SelectItem value="Inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </FilterToolbar>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/clients/${row.id}`)}
      />
    </PageContainer>
  );
}
