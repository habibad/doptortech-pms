"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ExternalLinkIcon, FileCheck2Icon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  DELIVERABLE_STATUSES,
  DELIVERABLE_TYPES,
  DELIVERABLE_TYPE_LABELS,
  type DeliverableDto,
  type DeliverableType,
} from "@/modules/deliverables";
import { DELIVERABLE_STATUS_LABELS } from "@/modules/projects";
import type { TaskSummaryDto } from "@/modules/tasks";
import { formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function DeliverablesListView() {
  const router = useRouter();
  const { user, hasPermission } = useAuthorization();
  const capabilities = useEffectiveCapabilities();

  const canSubmit = capabilities.canSubmitDeliverable;
  const canReview = hasPermission(PERMISSION_CODES.DELIVERABLES_REVIEW);

  const [items, setItems] = useState<DeliverableDto[]>([]);
  const [tasks, setTasks] = useState<TaskSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [submitOpen, setSubmitOpen] = useState(false);
  const [taskId, setTaskId] = useState("");
  const [deliverableType, setDeliverableType] = useState<DeliverableType>("CODE_PR");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tasks?scope=my&page=1&pageSize=100", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: { items: TaskSummaryDto[] } }) => {
        if (!cancelled && payload.success && payload.data) {
          setTasks(payload.data.items);
          if (payload.data.items[0]) {
            setTaskId((prev) => prev || payload.data!.items[0]!.id);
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

        const res = await fetch(`/api/deliverables?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: {
            items: DeliverableDto[];
            pagination: { page: number; pageSize: number; total: number; totalPages: number };
          };
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load deliverables.");
        }
        if (!cancelled) {
          setItems(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load deliverables.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter, reloadNonce]);

  async function handleSubmitDeliverable(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/deliverables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId,
          deliverableType,
          title,
          description,
          referenceUrl: referenceUrl || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to submit deliverable.");
        return;
      }
      toast.success("Deliverable submitted.");
      setSubmitOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error submitting deliverable.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Deliverables & Reviews"
        description="Versioned developer deliverables, internal PM reviews, and revision tracking (submitters cannot self-approve)."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Deliverables
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canSubmit ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setDeliverableType("CODE_PR");
                  setTitle("");
                  setDescription("");
                  setReferenceUrl("");
                  setSubmitOpen(true);
                }}
              >
                <FileCheck2Icon className="mr-1.5 size-4" />
                Submit Deliverable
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
          placeholder="Search deliverable code, title, task, or project..."
          className="w-full sm:w-80"
        />
        <select
          aria-label="Filter by deliverable status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="ALL">All Statuses</option>
          {DELIVERABLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {DELIVERABLE_STATUS_LABELS[st]}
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
      ) : items.length === 0 ? (
        <EmptyState
          title="No deliverables found"
          description="Developers submit deliverables from assigned tasks for Project Manager review."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Deliverable</TableHead>
                    <TableHead>Project / Task</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Submitted By</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((d) => {
                    const isSelf = d.submittedById === user?.employeeId;
                    const needsReview =
                      canReview &&
                      !isSelf &&
                      (d.status === "SUBMITTED" || d.status === "UNDER_REVIEW");
                    return (
                      <TableRow
                        key={d.id}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => router.push(`/deliverables/${d.id}`)}
                      >
                        <TableCell>
                          <Link
                            href={`/deliverables/${d.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {d.deliverableCode} v{d.versionNumber}
                          </Link>
                          <div className="font-medium text-foreground">{d.title}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-mono text-primary">{d.projectCode}</div>
                          <div className="text-muted-foreground">{d.taskCode}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[10px]">
                            {DELIVERABLE_TYPE_LABELS[d.deliverableType] ?? d.deliverableType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{d.submittedByName}</TableCell>
                        <TableCell>
                          <StatusBadge status={DELIVERABLE_STATUS_LABELS[d.status]} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDateTime(d.submittedAt)}
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            {d.referenceUrl ? (
                              <Button
                                size="xs"
                                variant="ghost"
                                render={<a href={d.referenceUrl} target="_blank" rel="noreferrer" />}
                              >
                                <ExternalLinkIcon className="size-3.5" />
                              </Button>
                            ) : null}
                            <Button
                              size="xs"
                              variant={needsReview ? "default" : "outline"}
                              render={<Link href={`/deliverables/${d.id}`} />}
                            >
                              {needsReview ? "Review" : "View"}
                            </Button>
                          </div>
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

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit Deliverable</DialogTitle>
            <DialogDescription>
              Versioned artifact submission linked to one of your assigned tasks.
            </DialogDescription>
          </DialogHeader>
          {tasks.length === 0 ? (
            <div className="space-y-4 py-2 text-sm">
              <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                You do not have any assigned tasks yet. Once your Project Manager assigns you to a
                task on a verified Project, you can submit deliverables here or from Task Detail.
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSubmitDeliverable} className="space-y-3">
              {formError ? (
                <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                  {formError}
                </div>
              ) : null}
              <div className="space-y-1">
                <Label>Assigned Task *</Label>
                <select
                  required
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.taskCode} — {t.title} ({t.projectCode})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Deliverable Type *</Label>
                <select
                  value={deliverableType}
                  onChange={(e) => setDeliverableType(e.target.value as DeliverableType)}
                  className={SELECT_CLS}
                >
                  {DELIVERABLE_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {DELIVERABLE_TYPE_LABELS[dt]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Title *</Label>
                <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Description *</Label>
                <Textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Reference Link / Artifact URL (Optional)</Label>
                <Input
                  type="url"
                  value={referenceUrl}
                  onChange={(e) => setReferenceUrl(e.target.value)}
                  placeholder="https://github.com/..."
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit Deliverable"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
