"use client";

import { useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { AUDIT_LOGS, getMemberById, type AuditLogEntry } from "@/data";
import { formatDateTime } from "@/lib/utils";

export default function AuditLogsPage() {
  const [search, setSearch] = useState("");

  const filtered = AUDIT_LOGS.filter((log) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const actor = getMemberById(log.actorId);
    return (
      log.action.toLowerCase().includes(q) ||
      log.entityType.toLowerCase().includes(q) ||
      log.entityId.toLowerCase().includes(q) ||
      log.description.toLowerCase().includes(q) ||
      (actor?.name.toLowerCase().includes(q) ?? false)
    );
  });

  const columns: DataTableColumn<AuditLogEntry>[] = [
    {
      key: "actor",
      header: "Actor",
      cell: (row) => <span className="font-medium">{getMemberById(row.actorId)?.name}</span>,
    },
    {
      key: "action",
      header: "Action",
      cell: (row) => <Badge variant="outline">{row.action}</Badge>,
    },
    {
      key: "entity",
      header: "Entity",
      cell: (row) => (
        <span className="font-mono text-xs">
          {row.entityType} ({row.entityId})
        </span>
      ),
    },
    {
      key: "description",
      header: "Description",
      cell: (row) => <span className="text-xs text-muted-foreground">{row.description}</span>,
    },
    {
      key: "ip",
      header: "IP Address",
      cell: (row) => <span className="font-mono text-xs text-muted-foreground">{row.ipAddress}</span>,
    },
    {
      key: "date",
      header: "Timestamp",
      sortValue: (row) => row.timestamp,
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDateTime(row.timestamp)}</span>,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="System Audit Logs"
        description="Immutable security and governance event ledger (sample demo entries)."
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search actor, action, entity..." />
      </FilterToolbar>

      <DataTable data={filtered} columns={columns} getRowId={(row) => row.id} />
    </PageContainer>
  );
}
