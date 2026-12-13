"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  FileCheck2Icon,
  SendIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  DELIVERABLE_TYPES,
  DELIVERABLE_TYPE_LABELS,
  type DeliverableType,
} from "@/modules/deliverables";
import {
  PRIORITY_LABELS,
  type CanonicalTaskStatusCode,
  type ProjectDetailDto,
} from "@/modules/projects";
import { TASK_STATUS_LABELS, type TaskDetailDto } from "@/modules/tasks";
import {
  DynamicContributionEditor,
  computeAllocationTotalBasisPoints,
  type DeveloperAllocationRow,
} from "./dynamic-contribution-editor";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function TaskDetailView({ taskId }: { taskId: string }) {
  const { user, hasPermission } = useAuthorization();
  const capabilities = useEffectiveCapabilities();

  const [task, setTask] = useState<TaskDetailDto | null>(null);
  const [project, setProject] = useState<ProjectDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Dynamic allocation modal (PM Only)
  const [allocOpen, setAllocOpen] = useState(false);
  const [allocRows, setAllocRows] = useState<DeveloperAllocationRow[]>([]);

  // Status transition dialog
  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<CanonicalTaskStatusCode>("IN_PROGRESS");
  const [statusRemarks, setStatusRemarks] = useState("");
  const [blockerReason, setBlockerReason] = useState("");

  // Comment & Dev update
  const [newComment, setNewComment] = useState("");
  const [devUpdateOpen, setDevUpdateOpen] = useState(false);
  const [updTitle, setUpdTitle] = useState("");
  const [updContent, setUpdContent] = useState("");
  const [updWorkDone, setUpdWorkDone] = useState("");
  const [updRemaining, setUpdRemaining] = useState("");

  // Submit deliverable modal
  const [dlvOpen, setDlvOpen] = useState(false);
  const [dlvType, setDlvType] = useState<DeliverableType>("CODE_PR");
  const [dlvTitle, setDlvTitle] = useState("");
  const [dlvDesc, setDlvDesc] = useState("");
  const [dlvRefUrl, setDlvRefUrl] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/tasks/${taskId}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: TaskDetailDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Task not found.");
        }
        if (cancelled) return;
        setTask(payload.data);
        setErrorMessage(null);

        const prjRes = await fetch(`/api/projects/${payload.data.projectId}`, {
          cache: "no-store",
        });
        const prjPayload = (await prjRes.json()) as {
          success: boolean;
          data?: ProjectDetailDto;
        };
        if (!cancelled && prjPayload.success && prjPayload.data) {
          setProject(prjPayload.data);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load task.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [taskId, reloadNonce]);

  if (loading && !task) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !task) {
    return (
      <PageContainer>
        <EmptyState
          title="Task unavailable"
          description={errorMessage ?? "Task not found or access denied."}
          action={
            <Button variant="outline" render={<Link href="/tasks" />}>
              Back to Tasks
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const currentEmpId = user?.employeeId ?? null;
  const isAssignedDev =
    Boolean(currentEmpId) && task.assignees.some((a) => a.employeeId === currentEmpId);
  const isSystemAdmin = hasPermission(PERMISSION_CODES.SYSTEM_MANAGE);
  const isProjectPm =
    Boolean(currentEmpId) &&
    Boolean(
      project?.assignments.some(
        (a) =>
          a.endedAt === null &&
          a.assignmentRole === "PROJECT_MANAGER" &&
          a.employee.id === currentEmpId,
      ),
    );

  const canManageTask =
    capabilities.canManageMilestonesTasks && (isSystemAdmin || isProjectPm || !project);
  const canWorkOnTask = canManageTask || (capabilities.canSubmitDeliverable && isAssignedDev);
  const canSubmitDeliverable =
    capabilities.canSubmitDeliverable && (isSystemAdmin || isAssignedDev);

  const availableStatusTargets: CanonicalTaskStatusCode[] = canManageTask
    ? (
        [
          "TODO",
          "IN_PROGRESS",
          "SUBMITTED_UNDER_REVIEW",
          "REVISION_REQUIRED",
          "APPROVED_COMPLETED",
          "BLOCKED",
        ] as const
      ).filter((c) => c !== task.statusCode)
    : (() => {
        if (task.statusCode === "TODO") return ["IN_PROGRESS", "BLOCKED"] as const;
        if (task.statusCode === "IN_PROGRESS")
          return ["SUBMITTED_UNDER_REVIEW", "BLOCKED", "TODO"] as const;
        if (task.statusCode === "SUBMITTED_UNDER_REVIEW") return ["BLOCKED"] as const;
        if (task.statusCode === "REVISION_REQUIRED")
          return ["IN_PROGRESS", "SUBMITTED_UNDER_REVIEW", "BLOCKED"] as const;
        if (task.statusCode === "BLOCKED")
          return ["IN_PROGRESS", "TODO", "REVISION_REQUIRED"] as const;
        return [] as const;
      })();

  async function handleSaveAllocations(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    if (allocRows.length > 0 && computeAllocationTotalBasisPoints(allocRows) !== 10_000) {
      setFormError("Contribution shares must total exactly 100%.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/assignments`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignments: allocRows.map((r) => ({
            employeeId: r.employeeId,
            contributionShare: Number(r.contributionShare),
          })),
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: TaskDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to update developer split.");
        return;
      }
      toast.success("Dynamic developer contribution split updated.");
      setAllocOpen(false);
      setTask(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error updating assignments.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusTransition(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statusCode: nextStatus,
          remarks: statusRemarks || null,
          blockerReason: nextStatus === "BLOCKED" ? blockerReason || statusRemarks : null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: TaskDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to update task status.");
        return;
      }
      toast.success(`Task transitioned to ${TASK_STATUS_LABELS[nextStatus]}.`);
      setStatusOpen(false);
      setTask(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error updating task status.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!task || !newComment.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: newComment.trim() }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: TaskDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        toast.error(payload.error?.message ?? "Failed to add comment.");
        return;
      }
      setNewComment("");
      setTask(payload.data);
      toast.success("Comment posted.");
    } catch {
      toast.error("Network error posting comment.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePostDevUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${task.projectId}/updates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateType: "DEVELOPER_UPDATE",
          taskId: task.id,
          title: updTitle,
          content: updContent,
          workCompleted: updWorkDone || null,
          remainingWork: updRemaining || null,
          hasBlocker: task.statusCode === "BLOCKED",
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to post update.");
        return;
      }
      toast.success("Development update logged.");
      setDevUpdateOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error posting update.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitDeliverable(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/deliverables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: task.id,
          deliverableType: dlvType,
          title: dlvTitle,
          description: dlvDesc,
          referenceUrl: dlvRefUrl || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to submit deliverable.");
        return;
      }
      toast.success("Deliverable submitted for PM review.");
      setDlvOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error submitting deliverable.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <Link href="/tasks" className="inline-flex items-center gap-1 font-medium hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" />
          Back to Tasks
        </Link>
        <span>·</span>
        <Link href={`/projects/${task.projectId}`} className="font-mono text-primary hover:underline">
          Project {task.projectCode}
        </Link>
      </div>

      <PageHeader
        title={`${task.taskCode} — ${task.title}`}
        description={`${task.projectTitle}${task.milestoneTitle ? ` · Milestone: ${task.milestoneTitle}` : ""} · Weight: ${task.weight} · Due ${formatDate(task.deadline)}`}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <PriorityBadge priority={PRIORITY_LABELS[task.priority] as never} />
            <StatusBadge status={task.statusName} />
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageTask ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setAllocRows(
                    task.assignees.map((a) => ({
                      employeeId: a.employeeId,
                      contributionShare: String(Number(a.contributionShare)),
                    })),
                  );
                  setAllocOpen(true);
                }}
              >
                <UsersIcon className="mr-1.5 size-3.5" />
                Allocate Developers (%)
              </Button>
            ) : null}
            {canWorkOnTask && availableStatusTargets.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setNextStatus(availableStatusTargets[0]!);
                  setStatusRemarks("");
                  setBlockerReason("");
                  setStatusOpen(true);
                }}
              >
                Update Status
              </Button>
            ) : null}
            {canSubmitDeliverable ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setDlvType("CODE_PR");
                  setDlvTitle("");
                  setDlvDesc("");
                  setDlvRefUrl("");
                  setDlvOpen(true);
                }}
              >
                <FileCheck2Icon className="mr-1.5 size-3.5" />
                Submit Deliverable
              </Button>
            ) : null}
          </div>
        }
      />

      {!task.isSalesBriefVerified ? (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
          <CardContent className="flex items-center gap-3 p-3.5 text-xs">
            <AlertTriangleIcon className="size-4 shrink-0 text-amber-600" />
            <div>
              <strong>Sales Brief Verification Pending:</strong> Sales Manager must verify the latest
              Initial Client Sales Brief on{" "}
              <Link href={`/projects/${task.projectId}`} className="underline">
                {task.projectCode}
              </Link>{" "}
              before development execution (`In Progress` / Deliverable submission) can proceed.
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Left 2 Columns */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Specification & Progress</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1.5">
                <ProgressIndicator value={Math.round(Number(task.progressPercent))} />
                {task.statusCode === "BLOCKED" ? (
                  <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                    <strong>Blocked:</strong> {task.blockerReason ?? "Blocker reported"} (Previous
                    progress preserved: {task.previousProgressPercent ?? 0}%)
                  </div>
                ) : null}
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">Description</div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                  {task.description}
                </p>
              </div>

              <div className="border-t pt-3">
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Acceptance Criteria
                </div>
                {task.acceptanceCriteria.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No structured criteria itemized.</p>
                ) : (
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {task.acceptanceCriteria.map((ac, idx) => (
                      <li key={idx}>{ac}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Development Updates & Comments</CardTitle>
                <CardDescription>
                  Session-authenticated progress updates and technical discussion
                </CardDescription>
              </div>
              {canWorkOnTask ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setFormError(null);
                    setUpdTitle("");
                    setUpdContent("");
                    setUpdWorkDone("");
                    setUpdRemaining("");
                    setDevUpdateOpen(true);
                  }}
                >
                  Post Progress Update
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
              {task.updates.map((u) => (
                <div key={u.id} className="rounded-md border border-blue-200/70 bg-blue-50/30 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{u.title}</span>
                    <span className="text-muted-foreground">{formatDateTime(u.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-foreground">{u.content}</p>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    By {u.authorName} ({u.authorDesignation})
                  </div>
                </div>
              ))}

              <div className="space-y-2 border-t pt-3">
                {task.comments.map((c) => (
                  <div key={c.id} className="rounded-md border p-2.5 text-xs">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{c.authorName}</span>
                      <span>{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="mt-1">{c.comment}</p>
                  </div>
                ))}

                {canWorkOnTask ? (
                  <form onSubmit={handleAddComment} className="flex gap-2 pt-2">
                    <Input
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="Add technical note or blocker follow-up..."
                    />
                    <Button type="submit" size="sm" disabled={submitting || !newComment.trim()}>
                      <SendIcon className="mr-1 size-3.5" />
                      Post
                    </Button>
                  </form>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UsersIcon className="size-4 text-primary" />
                Developer Contribution Split
              </CardTitle>
              <CardDescription>
                Active allocations must total 100%. Project Manager controls dynamic rebalance.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {task.assignees.length === 0 ? (
                <p className="text-muted-foreground">No developers assigned to this task yet.</p>
              ) : (
                task.assignees.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-md border p-2.5"
                  >
                    <div>
                      <div className="font-semibold">{a.name}</div>
                      <div className="text-muted-foreground">{a.designation}</div>
                    </div>
                    <Badge className="font-mono">{Number(a.contributionShare)}%</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileCheck2Icon className="size-4 text-primary" />
                Deliverables ({task.deliverables.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {task.deliverables.length === 0 ? (
                <p className="text-muted-foreground">No deliverables submitted for this task yet.</p>
              ) : (
                task.deliverables.map((d) => (
                  <Link
                    key={d.id}
                    href={`/deliverables/${d.id}`}
                    className="block rounded-md border p-2.5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-primary">
                        {d.deliverableCode} v{d.versionNumber}
                      </span>
                      <StatusBadge status={d.status} />
                    </div>
                    <div className="mt-1 font-medium text-foreground">{d.title}</div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2Icon className="size-4 text-primary" />
                Status Transition History
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {task.statusHistory.length === 0 ? (
                <p className="text-muted-foreground">No status transitions recorded yet.</p>
              ) : (
                task.statusHistory.map((h) => (
                  <div key={h.id} className="border-l-2 border-primary/30 pl-2.5">
                    <div className="font-medium">
                      {h.oldStatusName} → {h.newStatusName}
                    </div>
                    {h.remarks ? <p className="text-muted-foreground">{h.remarks}</p> : null}
                    <div className="text-[11px] text-muted-foreground">
                      {h.changedByName} · {formatDateTime(h.changedAt)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ALLOCATE DEVELOPERS MODAL */}
      <Dialog open={allocOpen} onOpenChange={setAllocOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Dynamic Developer Assignment — {task.taskCode}</DialogTitle>
            <DialogDescription>
              Adjust each developer&apos;s effort percentage based on workload. Total must equal 100%.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAllocations} className="space-y-4">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <DynamicContributionEditor
              developers={project?.candidates.developers ?? []}
              rows={allocRows}
              onChange={setAllocRows}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAllocOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  (allocRows.length > 0 && computeAllocationTotalBasisPoints(allocRows) !== 10_000)
                }
              >
                {submitting ? "Saving..." : "Save Contribution Split"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* STATUS TRANSITION MODAL */}
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transition Task Status</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleStatusTransition} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Next Status *</Label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as CanonicalTaskStatusCode)}
                className={SELECT_CLS}
              >
                {availableStatusTargets.map((code) => (
                  <option key={code} value={code}>
                    {TASK_STATUS_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
            {nextStatus === "BLOCKED" ? (
              <div className="space-y-1">
                <Label>Blocker Reason *</Label>
                <Textarea
                  required
                  rows={2}
                  value={blockerReason}
                  onChange={(e) => setBlockerReason(e.target.value)}
                  placeholder="Awaiting client staging credentials..."
                />
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>
                Remarks {nextStatus === "REVISION_REQUIRED" ? "*" : "(Optional)"}
              </Label>
              <Textarea
                required={nextStatus === "REVISION_REQUIRED"}
                rows={2}
                value={statusRemarks}
                onChange={(e) => setStatusRemarks(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStatusOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Updating..." : "Confirm Transition"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* POST DEV UPDATE MODAL */}
      <Dialog open={devUpdateOpen} onOpenChange={setDevUpdateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Post Development Update</DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePostDevUpdate} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Title *</Label>
              <Input required value={updTitle} onChange={(e) => setUpdTitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Summary *</Label>
              <Textarea required rows={3} value={updContent} onChange={(e) => setUpdContent(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Work Completed</Label>
              <Input value={updWorkDone} onChange={(e) => setUpdWorkDone(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Remaining Work</Label>
              <Input value={updRemaining} onChange={(e) => setUpdRemaining(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDevUpdateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Publishing..." : "Publish Update"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* SUBMIT DELIVERABLE MODAL */}
      <Dialog open={dlvOpen} onOpenChange={setDlvOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit Deliverable for {task.taskCode}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitDeliverable} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Deliverable Type *</Label>
              <select
                value={dlvType}
                onChange={(e) => setDlvType(e.target.value as DeliverableType)}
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
              <Input required value={dlvTitle} onChange={(e) => setDlvTitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Description *</Label>
              <Textarea required rows={3} value={dlvDesc} onChange={(e) => setDlvDesc(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Reference Link / Artifact URL (Optional)</Label>
              <Input
                type="url"
                value={dlvRefUrl}
                onChange={(e) => setDlvRefUrl(e.target.value)}
                placeholder="https://github.com/..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDlvOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Deliverable"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
