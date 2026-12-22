"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2Icon,
  FolderKanbanIcon,
  LayoutGridIcon,
  ListIcon,
  RefreshCwIcon,
  RocketIcon,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  PRIORITY_LABELS,
  PRIORITY_LEVELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  type ProjectSummaryDto,
} from "@/modules/projects";
import { formatCurrency, formatDate } from "@/lib/utils";

interface ProjectsEnvelope {
  success: boolean;
  data?: {
    items: ProjectSummaryDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ProjectsDirectoryView({
  scope = "all",
}: {
  scope?: "all" | "my";
}) {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();

  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({
          scope,
          page: String(page),
          pageSize: "20",
        });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (priorityFilter !== "ALL") params.set("priority", priorityFilter);

        const res = await fetch(`/api/projects?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as ProjectsEnvelope;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load projects.");
        }
        if (!cancelled) {
          setProjects(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load projects.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [scope, page, search, statusFilter, priorityFilter, reloadNonce]);

  const hasFilters =
    search.trim().length > 0 || statusFilter !== "ALL" || priorityFilter !== "ALL";

  const title = scope === "my" ? "My Assigned Projects" : "All Projects";
  const description =
    scope === "my"
      ? "Projects where you currently hold an active Project Manager, Sales Manager, Sales Member, or Developer assignment."
      : "Centralized portfolio of agency projects launched from confirmed deals, weighted task progress, and delivery milestones.";

  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={description}
        badge={
          <Badge variant="outline" className="gap-1 tabular-nums">
            <FolderKanbanIcon className="size-3" />
            {pagination.total} Projects
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border p-0.5">
              <Button
                size="xs"
                variant={viewMode === "table" ? "secondary" : "ghost"}
                onClick={() => setViewMode("table")}
                aria-label="Table view"
              >
                <ListIcon className="size-3.5" />
              </Button>
              <Button
                size="xs"
                variant={viewMode === "cards" ? "secondary" : "ghost"}
                onClick={() => setViewMode("cards")}
                aria-label="Card view"
              >
                <LayoutGridIcon className="size-3.5" />
              </Button>
            </div>
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {capabilities.canLaunchProject ? (
              <Button size="sm" render={<Link href="/projects/launches" />}>
                <RocketIcon className="mr-1.5 size-4" />
                Launch Project
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search project code, title, or client..."
          className="w-full sm:w-80"
        />
        <select
          aria-label="Filter by project status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Statuses</option>
          {PROJECT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {PROJECT_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Priorities</option>
          {PRIORITY_LEVELS.map((pr) => (
            <option key={pr} value={pr}>
              {PRIORITY_LABELS[pr]}
            </option>
          ))}
        </select>
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setStatusFilter("ALL");
              setPriorityFilter("ALL");
              setPage(1);
            }}
          >
            Clear Filters
          </Button>
        ) : null}
      </FilterToolbar>

      {errorMessage ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description={
            hasFilters
              ? "No projects matched your active search or filters."
              : scope === "my"
                ? "You do not have any active project assignments yet."
                : "No projects have been launched yet. Confirm a deal in CRM and launch it from Project Launches."
          }
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setPriorityFilter("ALL");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : capabilities.canLaunchProject ? (
              <Button size="sm" render={<Link href="/projects/launches" />}>
                <RocketIcon className="mr-1.5 size-4" />
                Launch First Project
              </Button>
            ) : null
          }
        />
      ) : viewMode === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const pm = p.assignments.find((a) => a.assignmentRole === "PROJECT_MANAGER");
            const progress = Math.round(Number(p.progressPercent));
            return (
              <Card
                key={p.id}
                className="cursor-pointer transition-colors hover:border-primary/40"
                onClick={() => router.push(`/projects/${p.id}`)}
              >
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {p.projectCode}
                    </span>
                    <div className="flex items-center gap-1">
                      <PriorityBadge priority={PRIORITY_LABELS[p.priority] as never} />
                      <StatusBadge status={PROJECT_STATUS_LABELS[p.status]} />
                    </div>
                  </div>
                  <CardTitle className="line-clamp-1 text-base">{p.title}</CardTitle>
                  <div className="text-xs text-muted-foreground">
                    {p.client.companyName}
                    {p.leadSourceName
                      ? ` · ${p.leadSourceName}${p.sourceProfileName ? ` (${p.sourceProfileName})` : ""}`
                      : ""}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <ProgressIndicator value={progress} />
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>PM: {pm ? pm.employee.name : "Unassigned"}</span>
                    <span>Due: {formatDate(p.deadline)}</span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2">
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(Number(p.budget), p.currency)}
                    </span>
                    <span className="text-muted-foreground">
                      {p.counts.tasks} tasks · {p.counts.deliverables} deliverables
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Client & Deal</TableHead>
                    <TableHead>Managers</TableHead>
                    <TableHead>Sales Brief</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deadline</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projects.map((p) => {
                    const pm = p.assignments.find((a) => a.assignmentRole === "PROJECT_MANAGER");
                    const sm = p.assignments.find((a) => a.assignmentRole === "SALES_MANAGER");
                    const progress = Math.round(Number(p.progressPercent));
                    return (
                      <TableRow
                        key={p.id}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => router.push(`/projects/${p.id}`)}
                      >
                        <TableCell>
                          <Link
                            href={`/projects/${p.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {p.projectCode}
                          </Link>
                          <div className="line-clamp-1 font-medium text-foreground">{p.title}</div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{p.client.companyName}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {p.deal.dealCode}
                            {p.leadSourceName
                              ? ` · ${p.leadSourceName}${p.sourceProfileName ? ` (${p.sourceProfileName})` : ""}`
                              : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>PM: {pm ? pm.employee.name : "Unassigned"}</div>
                          <div className="text-muted-foreground">
                            SM: {sm ? sm.employee.name : "Unassigned"}
                          </div>
                        </TableCell>
                        <TableCell>
                          {p.verifiedSalesBriefId ? (
                            <Badge variant="outline" className="gap-1 border-emerald-300 text-[11px] text-emerald-700">
                              <CheckCircle2Icon className="size-3" />
                              v{p.verifiedBriefVersion} Verified
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[11px] text-amber-700">
                              Unverified
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="min-w-[140px]">
                          <ProgressIndicator value={progress} />
                        </TableCell>
                        <TableCell>
                          <PriorityBadge priority={PRIORITY_LABELS[p.priority] as never} />
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={PROJECT_STATUS_LABELS[p.status]} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(p.deadline)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} projects)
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
    </PageContainer>
  );
}
