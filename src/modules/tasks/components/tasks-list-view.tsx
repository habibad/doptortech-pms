"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarIcon, LayoutGridIcon, ListIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { PriorityLevel } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  CANONICAL_TASK_STATUS_CODES,
  PRIORITY_LABELS,
  PRIORITY_LEVELS,
  type AssignableEmployeeOptionDto,
  type ProjectDetailDto,
  type ProjectSummaryDto,
} from "@/modules/projects";
import { TASK_STATUS_LABELS, type TaskSummaryDto } from "@/modules/tasks";
import {
  DynamicContributionEditor,
  computeAllocationTotalBasisPoints,
  type DeveloperAllocationRow,
} from "./dynamic-contribution-editor";
import { formatDate } from "@/lib/utils";

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function TasksListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canCreateTask = capabilities.canManageMilestonesTasks;

  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [tasks, setTasks] = useState<TaskSummaryDto[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 30, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [scope, setScope] = useState<"all" | "my">("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Create Task modal
  const [createOpen, setCreateOpen] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState("");
  const [projectDetail, setProjectDetail] = useState<ProjectDetailDto | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [priority, setPriority] = useState<PriorityLevel>("MEDIUM");
  const [weight, setWeight] = useState("10");
  const [deadline, setDeadline] = useState("");
  const [allocations, setAllocations] = useState<DeveloperAllocationRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/projects?scope=my&page=1&pageSize=100", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: { items: ProjectSummaryDto[] } }) => {
        if (!cancelled && payload.success && payload.data) {
          setProjects(payload.data.items);
          if (payload.data.items[0]) {
            setTargetProjectId((prev) => prev || payload.data!.items[0]!.id);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  useEffect(() => {
    if (!createOpen || !targetProjectId) return;
    let cancelled = false;
    fetch(`/api/projects/${targetProjectId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: ProjectDetailDto }) => {
        if (!cancelled && payload.success && payload.data) {
          setProjectDetail(payload.data);
          setDeadline((prev) => prev || payload.data!.deadline);
          setMilestoneId(payload.data.milestones[0]?.id ?? "");
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [createOpen, targetProjectId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({
          scope,
          page: String(page),
          pageSize: "30",
        });
        if (search.trim()) params.set("search", search.trim());
        if (projectFilter !== "ALL") params.set("projectId", projectFilter);
        if (statusFilter !== "ALL") params.set("statusCode", statusFilter);

        const res = await fetch(`/api/tasks?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: {
            items: TaskSummaryDto[];
            pagination: { page: number; pageSize: number; total: number; totalPages: number };
          };
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load tasks.");
        }
        if (!cancelled) {
          setTasks(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load tasks.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [scope, page, search, projectFilter, statusFilter, reloadNonce]);

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!targetProjectId) return;
    if (allocations.length > 0 && computeAllocationTotalBasisPoints(allocations) !== 10_000) {
      setFormError("Active developer contribution shares must total exactly 100%.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: targetProjectId,
          milestoneId: milestoneId || null,
          title,
          description,
          priority,
          weight: Number(weight) || 1,
          deadline,
          assignments: allocations.map((a) => ({
            employeeId: a.employeeId,
            contributionShare: Number(a.contributionShare),
          })),
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to create task.");
        return;
      }
      toast.success("Task created.");
      setCreateOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error creating task.");
    } finally {
      setSubmitting(false);
    }
  }

  const developers: AssignableEmployeeOptionDto[] = projectDetail?.candidates.developers ?? [];
  const hasFilters =
    search.trim().length > 0 ||
    projectFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    scope === "my";

  return (
    <PageContainer>
      <PageHeader
        title="Tasks & Issues"
        description="Weighted development tasks, dynamic developer contribution splits, review submissions, and blocker tracking."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Tasks
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border p-0.5">
              <Button
                size="xs"
                variant={viewMode === "list" ? "secondary" : "ghost"}
                onClick={() => setViewMode("list")}
              >
                <ListIcon className="mr-1 size-3.5" />
                List
              </Button>
              <Button
                size="xs"
                variant={viewMode === "board" ? "secondary" : "ghost"}
                onClick={() => setViewMode("board")}
              >
                <LayoutGridIcon className="mr-1 size-3.5" />
                Board
              </Button>
            </div>
            <Button variant="outline" size="sm" render={<Link href="/tasks/calendar" />}>
              <CalendarIcon className="mr-1.5 size-3.5" />
              Calendar
            </Button>
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canCreateTask && projects.length > 0 ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setTitle("");
                  setDescription("");
                  setWeight("10");
                  setAllocations([]);
                  setCreateOpen(true);
                }}
              >
                <PlusIcon className="mr-1.5 size-4" />
                Create Task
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
          placeholder="Search task code, title, or project..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => {
            setProjectFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Accessible Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.projectCode} — {p.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by task status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Statuses</option>
          {CANONICAL_TASK_STATUS_CODES.map((code) => (
            <option key={code} value={code}>
              {TASK_STATUS_LABELS[code]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by assignment scope"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as "all" | "my");
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="all">All Permitted Tasks</option>
          <option value="my">Assigned To Me Only</option>
        </select>
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setProjectFilter("ALL");
              setStatusFilter("ALL");
              setScope("all");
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
      ) : viewMode === "board" ? (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 lg:grid-cols-6">
          {CANONICAL_TASK_STATUS_CODES.map((code) => {
            const colTasks = tasks.filter((t) => t.statusCode === code);
            return (
              <Card key={code} className="min-w-[210px] bg-muted/20">
                <CardHeader className="p-3 pb-2">
                  <div className="flex items-center justify-between gap-1">
                    <CardTitle className="text-xs font-semibold">
                      {TASK_STATUS_LABELS[code]}
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px]">
                      {colTasks.length}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 p-2.5 pt-0">
                  {colTasks.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-muted-foreground">Empty</p>
                  ) : (
                    colTasks.map((t) => (
                      <Link
                        key={t.id}
                        href={`/tasks/${t.id}`}
                        className="block space-y-1.5 rounded-md border bg-background p-2.5 text-xs transition-colors hover:border-primary/50"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-semibold text-primary">{t.taskCode}</span>
                          <PriorityBadge priority={PRIORITY_LABELS[t.priority] as never} />
                        </div>
                        <div className="line-clamp-2 font-medium text-foreground">{t.title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {t.projectCode} · Weight {t.weight}
                        </div>
                        {t.assignees.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {t.assignees.map((a) => (
                              <Badge key={a.id} variant="secondary" className="text-[10px]">
                                {a.name.split(" ")[0]} ({Number(a.contributionShare)}%)
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No tasks found"
          description={
            hasFilters
              ? "No tasks matched your current filters."
              : "Project Managers create weighted tasks inside active Projects."
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead>Project / Milestone</TableHead>
                    <TableHead>Weight</TableHead>
                    <TableHead>Assigned Developers (% Split)</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deadline</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tasks.map((t) => (
                    <TableRow
                      key={t.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => router.push(`/tasks/${t.id}`)}
                    >
                      <TableCell>
                        <Link
                          href={`/tasks/${t.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {t.taskCode}
                        </Link>
                        <div className="font-medium">{t.title}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-mono text-primary">{t.projectCode}</div>
                        <div className="text-muted-foreground">
                          {t.milestoneTitle ?? "No milestone"}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{t.weight}</TableCell>
                      <TableCell>
                        {t.assignees.length === 0 ? (
                          <span className="text-xs text-muted-foreground">Unassigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {t.assignees.map((a) => (
                              <Badge key={a.id} variant="secondary" className="text-[10px]">
                                {a.name} ({Number(a.contributionShare)}%)
                              </Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="min-w-[120px]">
                        <ProgressIndicator value={Math.round(Number(t.progressPercent))} />
                      </TableCell>
                      <TableCell>
                        <PriorityBadge priority={PRIORITY_LABELS[t.priority] as never} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={t.statusName} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(t.deadline)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} tasks)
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Weighted Task</DialogTitle>
            <DialogDescription>
              Define task weight and dynamically split contribution share across Developers.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTask} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Project *</Label>
              <select
                required
                value={targetProjectId}
                onChange={(e) => {
                  setTargetProjectId(e.target.value);
                  setAllocations([]);
                }}
                className={SELECT_CLS}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Task Title *</Label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Milestone</Label>
                <select
                  value={milestoneId}
                  onChange={(e) => setMilestoneId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">No milestone</option>
                  {(projectDetail?.milestones ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Priority</Label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className={SELECT_CLS}
                >
                  {PRIORITY_LEVELS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Weight (&gt; 0) *</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Due Date *</Label>
                <Input type="date" required value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Description *</Label>
              <Textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <DynamicContributionEditor
              developers={developers}
              rows={allocations}
              onChange={setAllocations}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  (allocations.length > 0 &&
                    computeAllocationTotalBasisPoints(allocations) !== 10_000)
                }
              >
                {submitting ? "Creating..." : "Create Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
