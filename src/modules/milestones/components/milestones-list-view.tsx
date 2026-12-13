"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FlagIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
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
import type { MilestoneStatus } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { MILESTONE_STATUSES, type MilestoneDto } from "@/modules/milestones";
import { MILESTONE_STATUS_LABELS, type ProjectSummaryDto } from "@/modules/projects";
import { formatDate } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function MilestonesListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canCreate = capabilities.canManageMilestonesTasks;

  const [milestones, setMilestones] = useState<MilestoneDto[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [deadline, setDeadline] = useState("");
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
            const first = payload.data.items[0];
            setProjectId((prev) => prev || first.id);
            setStartDate((prev) => prev || first.launchDate);
            setDeadline((prev) => prev || first.deadline);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (projectFilter !== "ALL") params.set("projectId", projectFilter);

        const res = await fetch(`/api/milestones?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: {
            items: MilestoneDto[];
            pagination: { page: number; pageSize: number; total: number; totalPages: number };
          };
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load milestones.");
        }
        if (!cancelled) {
          setMilestones(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load milestones.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter, projectFilter, reloadNonce]);

  async function handleCreateMilestone(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/milestones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          title,
          description: description || null,
          startDate,
          deadline,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to create milestone.");
        return;
      }
      toast.success("Milestone created.");
      setCreateOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error creating milestone.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Milestones"
        description="Project delivery phases linked to weighted execution tasks (progress calculated strictly from leaf tasks)."
        badge={
          <Badge variant="outline" className="gap-1 tabular-nums">
            <FlagIcon className="size-3" />
            {pagination.total} Milestones
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canCreate && projects.length > 0 ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setTitle("");
                  setDescription("");
                  setCreateOpen(true);
                }}
              >
                <PlusIcon className="mr-1.5 size-4" />
                Add Milestone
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
          placeholder="Search milestone title or project..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => {
            setProjectFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="ALL">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.projectCode} — {p.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by milestone status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="ALL">All Statuses</option>
          {MILESTONE_STATUSES.map((st: MilestoneStatus) => (
            <option key={st} value={st}>
              {MILESTONE_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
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
        <LoadingSkeleton rows={5} />
      ) : milestones.length === 0 ? (
        <EmptyState
          title="No milestones found"
          description="Project Managers add ordered milestones inside launched Projects."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Milestone</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead>Schedule</TableHead>
                    <TableHead>Tasks</TableHead>
                    <TableHead>Weighted Progress</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {milestones.map((ms) => (
                    <TableRow
                      key={ms.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => router.push(`/milestones/${ms.id}`)}
                    >
                      <TableCell className="font-mono text-xs">#{ms.displayOrder}</TableCell>
                      <TableCell>
                        <Link
                          href={`/milestones/${ms.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-foreground hover:text-primary"
                        >
                          {ms.title}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Link
                          href={`/projects/${ms.projectId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-primary hover:underline"
                        >
                          {ms.projectCode}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(ms.startDate)} → {formatDate(ms.deadline)}
                      </TableCell>
                      <TableCell className="tabular-nums">{ms.tasksCount}</TableCell>
                      <TableCell className="min-w-[130px]">
                        <ProgressIndicator value={Math.round(ms.progressPercent)} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={MILESTONE_STATUS_LABELS[ms.status]} />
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
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Project Milestone</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateMilestone} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Project *</Label>
              <select
                required
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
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
              <Label>Title *</Label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Start Date *</Label>
                <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Deadline *</Label>
                <Input type="date" required value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Milestone"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
