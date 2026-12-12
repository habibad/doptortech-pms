"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageContainer } from "@/components/shared/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AuditLogItemDto } from "@/modules/audit";

interface AuditEnvelope {
  success: boolean;
  data?: {
    items: AuditLogItemDto[];
    pagination: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };
  error?: {
    message?: string;
  };
}

const KNOWN_ACTIONS = [
  "AUTH_LOGIN_SUCCESS",
  "AUTH_LOGIN_FAILED",
  "AUTH_LOGOUT",
  "AUTH_PASSWORD_CHANGED",
  "AUTH_PASSWORD_RESET_REQUESTED",
  "AUTH_PASSWORD_RESET_COMPLETED",
  "AUTH_SESSION_REVOKED",
  "AUTH_ADMIN_PROVISIONED",
  "RBAC_ACCESS_DENIED",
  "RBAC_ROLE_CHANGED",
  "EMPLOYEE_ONBOARDED",
  "EMPLOYEE_PROFILE_UPDATED",
  "EMPLOYEE_ACTIVATED",
  "EMPLOYEE_DEACTIVATED",
];

function summarizeJson(value: unknown): string {
  if (value === null || value === undefined) return "—";
  try {
    const raw = JSON.stringify(value);
    return raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
  } catch {
    return "—";
  }
}

export function AuditLogsView() {
  const [items, setItems] = useState<AuditLogItemDto[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const triggerReload = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchAuditLogs() {
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "20",
        });
        if (search.trim()) params.set("search", search.trim());
        if (actionFilter) params.set("action", actionFilter);

        const res = await fetch(`/api/audit-logs?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as AuditEnvelope;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to fetch audit logs.");
        }

        if (!cancelled) {
          setItems(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to fetch audit logs.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchAuditLogs();
    return () => {
      cancelled = true;
    };
  }, [page, search, actionFilter, reloadNonce]);

  return (
    <PageContainer>
      <PageHeader
        title="Security & System Audit Logs"
        description="Immutable PostgreSQL audit trail across authentication, RBAC role assignments, employee lifecycle mutations, and denied access attempts."
        badge={
          <Badge variant="outline" className="gap-1">
            <ShieldCheckIcon className="size-3" />
            {pagination.total} Events
          </Badge>
        }
        actions={
          <Button size="sm" variant="outline" onClick={triggerReload} disabled={loading}>
            <RefreshCwIcon className="mr-1.5 size-3.5" />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search action, entity type, or actor..."
              />
            </div>
            <select
              aria-label="Filter by audit action"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <option value="">All Security Actions</option>
              {KNOWN_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {errorMessage ? (
            <div className="mb-4 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{errorMessage}</span>
              <Button variant="outline" size="sm" onClick={triggerReload}>
                Retry
              </Button>
            </div>
          ) : null}

          {loading ? (
            <LoadingSkeleton rows={6} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No audit events match your filter"
              description="Try clearing the action or search filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Target Entity</TableHead>
                    <TableHead>Metadata Summary</TableHead>
                    <TableHead>IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {new Date(entry.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            entry.action === "RBAC_ACCESS_DENIED" ||
                            entry.action === "AUTH_LOGIN_FAILED" ||
                            entry.action === "EMPLOYEE_DEACTIVATED"
                              ? "destructive"
                              : "outline"
                          }
                          className="font-mono text-[11px]"
                        >
                          {entry.action}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {entry.actor ? (
                          <div>
                            <div className="text-xs font-medium">{entry.actor.name}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {entry.actor.email}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">System / Anonymous</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-medium">{entry.entityType}</span>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {entry.entityId.slice(0, 8)}…
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs font-mono text-[11px] text-muted-foreground">
                        {summarizeJson(entry.newValues ?? entry.oldValues)}
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {entry.ipAddress ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {pagination.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
