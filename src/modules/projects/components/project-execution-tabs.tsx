"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  FileCheck2Icon,
  GitPullRequestIcon,
  LayersIcon,
  MessageSquarePlusIcon,
  PlusIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { MilestoneStatus, PriorityLevel } from "@/generated/prisma/enums";
import {
  DELIVERABLE_TYPES,
  DELIVERABLE_TYPE_LABELS,
  type DeliverableType,
} from "@/modules/deliverables";
import { MILESTONE_STATUSES } from "@/modules/milestones";
import {
  DELIVERABLE_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  PRIORITY_LABELS,
  PRIORITY_LEVELS,
  SCOPE_CHANGE_STATUS_LABELS,
  type ProjectDetailDto,
} from "@/modules/projects";
import { TASK_STATUS_LABELS } from "@/modules/tasks";
import {
  DynamicContributionEditor,
  computeAllocationTotalBasisPoints,
  type DeveloperAllocationRow,
} from "@/modules/tasks/components/dynamic-contribution-editor";
import { ProjectCommunicationTimelineCard } from "@/modules/communications/components/project-communication-timeline-card";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

interface ProjectExecutionTabsProps {
  project: ProjectDetailDto;
  currentEmployeeId: string | null;
  canManageExecution: boolean;
  canSubmitDeliverable: boolean;
  canReviewDeliverable: boolean;
  canPostDevUpdate: boolean;
  canPostSalesUpdate: boolean;
  canRequestScopeChange: boolean;
  onRefresh: () => void;
}

export function ProjectExecutionTabs({
  project,
  currentEmployeeId,
  canManageExecution,
  canSubmitDeliverable,
  canReviewDeliverable,
  canPostDevUpdate,
  canPostSalesUpdate,
  canRequestScopeChange,
  onRefresh,
}: ProjectExecutionTabsProps) {
  const isLocked = project.status === "DELIVERED" || project.status === "CANCELLED";

  // Milestone modal state
  const [msOpen, setMsOpen] = useState(false);
  const [editingMsId, setEditingMsId] = useState<string | null>(null);
  const [msTitle, setMsTitle] = useState("");
  const [msDescription, setMsDescription] = useState("");
  const [msStart, setMsStart] = useState(project.launchDate);
  const [msDeadline, setMsDeadline] = useState(project.deadline);
  const [msStatus, setMsStatus] = useState<MilestoneStatus>("PLANNED");

  // Create task modal state
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskCriteria, setTaskCriteria] = useState("");
  const [taskMilestoneId, setTaskMilestoneId] = useState("");
  const [taskParentId, setTaskParentId] = useState("");
  const [taskPriority, setTaskPriority] = useState<PriorityLevel>("MEDIUM");
  const [taskWeight, setTaskWeight] = useState("10");
  const [taskDeadline, setTaskDeadline] = useState(project.deadline);
  const [taskAllocations, setTaskAllocations] = useState<DeveloperAllocationRow[]>([]);

  // Rebalance task developers modal state
  const [allocTask, setAllocTask] = useState<ProjectDetailDto["tasks"][number] | null>(null);
  const [allocRows, setAllocRows] = useState<DeveloperAllocationRow[]>([]);

  // Submit Deliverable modal state
  const [dlvOpen, setDlvOpen] = useState(false);
  const [dlvTaskId, setDlvTaskId] = useState("");
  const [dlvType, setDlvType] = useState<DeliverableType>("CODE_PR");
  const [dlvTitle, setDlvTitle] = useState("");
  const [dlvDesc, setDlvDesc] = useState("");
  const [dlvRefUrl, setDlvRefUrl] = useState("");

  // Review Deliverable modal state
  const [reviewDlv, setReviewDlv] = useState<ProjectDetailDto["deliverables"][number] | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"APPROVED" | "UNDER_REVIEW" | "REVISION_REQUIRED">("APPROVED");
  const [reviewFeedback, setReviewFeedback] = useState("");

  // Scope Change modals
  const [scCreateOpen, setScCreateOpen] = useState(false);
  const [scSource, setScSource] = useState<"CLIENT_REQUEST" | "INTERNAL_DISCOVERY" | "TECHNICAL_ADJUSTMENT">("CLIENT_REQUEST");
  const [scReason, setScReason] = useState("");
  const [scImpact, setScImpact] = useState("");
  const [scItemType, setScItemType] = useState("Feature Scope Addition");
  const [scOldVal, setScOldVal] = useState("");
  const [scNewVal, setScNewVal] = useState("");
  const [reviewSc, setReviewSc] = useState<ProjectDetailDto["scopeChanges"][number] | null>(null);
  const [scDecision, setScDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [scReviewNotes, setScReviewNotes] = useState("");

  // Project Update modal state
  const [updOpen, setUpdOpen] = useState(false);
  const [updType, setUpdType] = useState<"DEVELOPER_UPDATE" | "SALES_UPDATE">("DEVELOPER_UPDATE");
  const [updTaskId, setUpdTaskId] = useState("");
  const [updTitle, setUpdTitle] = useState("");
  const [updContent, setUpdContent] = useState("");
  const [updHasBlocker, setUpdHasBlocker] = useState(false);
  const [updWorkDone, setUpdWorkDone] = useState("");
  const [updRemaining, setUpdRemaining] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentingId, setCommentingId] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // ---------------- MILESTONES ----------------
  function openCreateMilestone() {
    setFormError(null);
    setEditingMsId(null);
    setMsTitle("");
    setMsDescription("");
    setMsStart(project.launchDate);
    setMsDeadline(project.deadline);
    setMsStatus("PLANNED");
    setMsOpen(true);
  }

  function openEditMilestone(ms: ProjectDetailDto["milestones"][number]) {
    setFormError(null);
    setEditingMsId(ms.id);
    setMsTitle(ms.title);
    setMsDescription(ms.description ?? "");
    setMsStart(ms.startDate);
    setMsDeadline(ms.deadline);
    setMsStatus(ms.status);
    setMsOpen(true);
  }

  async function handleSaveMilestone(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const url = editingMsId ? `/api/milestones/${editingMsId}` : "/api/milestones";
      const method = editingMsId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingMsId ? {} : { projectId: project.id }),
          title: msTitle,
          description: msDescription || null,
          startDate: msStart,
          deadline: msDeadline,
          status: msStatus,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to save milestone.");
        return;
      }
      toast.success(editingMsId ? "Milestone updated." : "Milestone created.");
      setMsOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error saving milestone.");
    } finally {
      setSubmitting(false);
    }
  }

  async function moveMilestone(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= project.milestones.length) return;
    const reordered = [...project.milestones];
    const [item] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, item!);

    try {
      const res = await fetch("/api/milestones/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          orderedMilestoneIds: reordered.map((m) => m.id),
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        toast.error(payload.error?.message ?? "Unable to reorder milestones.");
        return;
      }
      toast.success("Milestone order updated.");
      onRefresh();
    } catch {
      toast.error("Failed to reorder milestones.");
    }
  }

  // ---------------- TASKS & DYNAMIC ALLOCATION ----------------
  function openCreateTaskDialog() {
    setFormError(null);
    setTaskTitle("");
    setTaskDesc("");
    setTaskCriteria("");
    setTaskMilestoneId(project.milestones[0]?.id ?? "");
    setTaskParentId("");
    setTaskPriority("MEDIUM");
    setTaskWeight("10");
    setTaskDeadline(project.deadline);
    setTaskAllocations([]);
    setTaskOpen(true);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (taskAllocations.length > 0 && computeAllocationTotalBasisPoints(taskAllocations) !== 10_000) {
      setFormError("Active developer contribution shares must total exactly 100%.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const criteriaList = taskCriteria
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          milestoneId: taskMilestoneId || null,
          parentTaskId: taskParentId || null,
          title: taskTitle,
          description: taskDesc,
          acceptanceCriteria: criteriaList,
          priority: taskPriority,
          weight: Number(taskWeight) || 1,
          deadline: taskDeadline,
          assignments: taskAllocations.map((a) => ({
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
      toast.success(`Task "${taskTitle}" created.`);
      setTaskOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error creating task.");
    } finally {
      setSubmitting(false);
    }
  }

  function openRebalanceDialog(task: ProjectDetailDto["tasks"][number]) {
    setFormError(null);
    setAllocTask(task);
    setAllocRows(
      task.assignees.map((a) => ({
        employeeId: a.employeeId,
        contributionShare: String(Number(a.contributionShare)),
      })),
    );
  }

  async function handleSaveAllocations(e: React.FormEvent) {
    e.preventDefault();
    if (!allocTask) return;
    if (allocRows.length > 0 && computeAllocationTotalBasisPoints(allocRows) !== 10_000) {
      setFormError("Contribution shares must total exactly 100%.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/tasks/${allocTask.id}/assignments`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignments: allocRows.map((r) => ({
            employeeId: r.employeeId,
            contributionShare: Number(r.contributionShare),
          })),
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update developer split.");
        return;
      }
      toast.success(`Updated developer allocation for ${allocTask.taskCode}.`);
      setAllocTask(null);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error updating allocation.");
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------- DELIVERABLES ----------------
  const submittableTasks = project.tasks.filter((t) =>
    t.assignees.some((a) => a.employeeId === currentEmployeeId),
  );
  const deliverableTaskOptions =
    submittableTasks.length > 0 ? submittableTasks : project.tasks;

  function openDeliverableDialog() {
    setFormError(null);
    setDlvTaskId(deliverableTaskOptions[0]?.id ?? "");
    setDlvType("CODE_PR");
    setDlvTitle("");
    setDlvDesc("");
    setDlvRefUrl("");
    setDlvOpen(true);
  }

  async function handleSubmitDeliverable(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/deliverables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: dlvTaskId,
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
      toast.success("Deliverable submitted.");
      setDlvOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error submitting deliverable.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewDeliverable(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewDlv) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/deliverables/${reviewDlv.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: reviewDecision,
          reviewType: "INTERNAL_REVIEW",
          feedback: reviewFeedback,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to review deliverable.");
        return;
      }
      toast.success(`Deliverable ${reviewDlv.deliverableCode} marked ${reviewDecision}.`);
      setReviewDlv(null);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error reviewing deliverable.");
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------- SCOPE CHANGES ----------------
  async function handleCreateScopeChange(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/scope-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeSource: scSource,
          changeReason: scReason,
          impactSummary: scImpact || null,
          items: [
            {
              changeType: scItemType,
              oldValue: scOldVal || "Original baseline scope",
              proposedValue: scNewVal,
            },
          ],
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to propose scope change.");
        return;
      }
      toast.success("Scope change request logged for PM/Admin review.");
      setScCreateOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error submitting scope change.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewScopeChange(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewSc) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/scope-changes/${reviewSc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: scDecision,
          reviewNotes: scReviewNotes || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to review scope change.");
        return;
      }
      toast.success(`Scope change ${scDecision}.`);
      setReviewSc(null);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error reviewing scope change.");
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------- PROJECT UPDATES ----------------
  function openPostUpdate(type: "DEVELOPER_UPDATE" | "SALES_UPDATE") {
    setFormError(null);
    setUpdType(type);
    setUpdTaskId("");
    setUpdTitle("");
    setUpdContent("");
    setUpdHasBlocker(false);
    setUpdWorkDone("");
    setUpdRemaining("");
    setUpdOpen(true);
  }

  async function handlePostUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/updates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateType: updType,
          taskId: updTaskId || null,
          title: updTitle,
          content: updContent,
          hasBlocker: updHasBlocker,
          workCompleted: updWorkDone || null,
          remainingWork: updRemaining || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to post update.");
        return;
      }
      toast.success("Project update published.");
      setUpdOpen(false);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error posting update.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddUpdateComment(updateId: string) {
    const content = (commentDrafts[updateId] ?? "").trim();
    if (content.length < 2) {
      toast.error("Comment must be at least 2 characters.");
      return;
    }
    setCommentingId(updateId);
    try {
      const res = await fetch(`/api/project-updates/${updateId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        toast.error(payload.error?.message ?? "Unable to post comment.");
        return;
      }
      toast.success("Comment posted and project developers notified.");
      setCommentDrafts((prev) => ({ ...prev, [updateId]: "" }));
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      onRefresh();
    } catch {
      toast.error("Network error posting comment.");
    } finally {
      setCommentingId(null);
    }
  }

  return (
    <>
      {/* MILESTONES TAB */}
      <TabsContent value="milestones" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Project Milestones</CardTitle>
            {canManageExecution && !isLocked ? (
              <Button size="sm" onClick={openCreateMilestone}>
                <PlusIcon className="mr-1.5 size-3.5" />
                Add Milestone
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {project.milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No milestones created yet. Milestones organize weighted execution tasks without
                altering leaf-task progress math.
              </p>
            ) : (
              project.milestones.map((ms, idx) => (
                <div
                  key={ms.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        #{ms.displayOrder}
                      </Badge>
                      <Link
                        href={`/milestones/${ms.id}`}
                        className="font-semibold hover:text-primary"
                      >
                        {ms.title}
                      </Link>
                      <StatusBadge status={MILESTONE_STATUS_LABELS[ms.status]} />
                    </div>
                    {ms.description ? (
                      <p className="text-xs text-muted-foreground">{ms.description}</p>
                    ) : null}
                    <div className="text-[11px] text-muted-foreground">
                      {formatDate(ms.startDate)} → {formatDate(ms.deadline)} · {ms.tasksCount} linked
                      tasks
                    </div>
                  </div>
                  {canManageExecution && !isLocked ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => void moveMilestone(idx, -1)}
                        aria-label="Move milestone up"
                      >
                        <ArrowUpIcon className="size-3.5" />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={idx === project.milestones.length - 1}
                        onClick={() => void moveMilestone(idx, 1)}
                        aria-label="Move milestone down"
                      >
                        <ArrowDownIcon className="size-3.5" />
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => openEditMilestone(ms)}
                      >
                        Edit
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* TASKS TAB */}
      <TabsContent value="tasks" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Tasks & Dynamic Developer Contribution Splits</CardTitle>
              <p className="text-xs text-muted-foreground">
                Project progress uses leaf-level task weights (parent tasks are never double-counted).
              </p>
            </div>
            {canManageExecution && !isLocked ? (
              <Button size="sm" onClick={openCreateTaskDialog}>
                <PlusIcon className="mr-1.5 size-3.5" />
                Create Task
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            {project.tasks.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">
                No tasks defined for this project yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Task</TableHead>
                      <TableHead>Milestone</TableHead>
                      <TableHead>Weight</TableHead>
                      <TableHead>Assigned Developers (% Split)</TableHead>
                      <TableHead>Progress</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Deadline</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {project.tasks.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <Link
                            href={`/tasks/${t.id}`}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {t.taskCode}
                          </Link>
                          <div className="font-medium text-foreground">{t.title}</div>
                          <PriorityBadge priority={PRIORITY_LABELS[t.priority] as never} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {t.milestoneTitle ?? "Unlinked"}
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
                        <TableCell className="font-mono text-xs font-semibold">
                          {Number(t.progressPercent)}%
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={t.statusName} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(t.deadline)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            {canManageExecution && !isLocked ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => openRebalanceDialog(t)}
                              >
                                <UsersIcon className="mr-1 size-3" />
                                Allocate %
                              </Button>
                            ) : null}
                            <Button
                              size="xs"
                              variant="outline"
                              render={<Link href={`/tasks/${t.id}`} />}
                            >
                              Open
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* DELIVERABLES TAB */}
      <TabsContent value="deliverables" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Deliverables & Internal Reviews</CardTitle>
              <p className="text-xs text-muted-foreground">
                Versioned deliverable submissions from assigned developers; submitters cannot approve their own work.
              </p>
            </div>
            {canSubmitDeliverable && !isLocked && project.tasks.length > 0 ? (
              <Button size="sm" onClick={openDeliverableDialog}>
                <FileCheck2Icon className="mr-1.5 size-3.5" />
                Submit Deliverable
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {project.deliverables.length === 0 ? (
              <p className="text-sm text-muted-foreground">No deliverables submitted yet.</p>
            ) : (
              project.deliverables.map((d) => {
                const isSelf = d.submittedById === currentEmployeeId;
                const canReviewThis =
                  canReviewDeliverable &&
                  !isSelf &&
                  (d.status === "SUBMITTED" || d.status === "UNDER_REVIEW");
                return (
                  <div key={d.id} className="space-y-2 rounded-md border p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/deliverables/${d.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {d.deliverableCode}
                        </Link>
                        <Badge variant="outline">v{d.versionNumber}</Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {DELIVERABLE_TYPE_LABELS[d.deliverableType] ?? d.deliverableType}
                        </Badge>
                        <StatusBadge status={DELIVERABLE_STATUS_LABELS[d.status]} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canReviewThis ? (
                          <Button
                            size="xs"
                            onClick={() => {
                              setFormError(null);
                              setReviewDlv(d);
                              setReviewDecision("APPROVED");
                              setReviewFeedback("");
                            }}
                          >
                            Review Deliverable
                          </Button>
                        ) : null}
                        <Button
                          size="xs"
                          variant="outline"
                          render={<Link href={`/deliverables/${d.id}`} />}
                        >
                          View
                        </Button>
                      </div>
                    </div>
                    <div className="font-medium">{d.title}</div>
                    <p className="text-xs text-muted-foreground">{d.description}</p>
                    <div className="text-[11px] text-muted-foreground">
                      Task: <span className="font-mono">{d.taskCode}</span> · Submitted by{" "}
                      {d.submittedByName} · {formatDateTime(d.submittedAt)}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* SCOPE CHANGES TAB */}
      <TabsContent value="scope" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Controlled Scope Change Requests</CardTitle>
              <p className="text-xs text-muted-foreground">
                Client-requested revisions remain separated from Developer rework and create versioned scope baselines upon approval.
              </p>
            </div>
            {canRequestScopeChange && !isLocked ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setScSource("CLIENT_REQUEST");
                  setScReason("");
                  setScImpact("");
                  setScItemType("Scope Adjustment");
                  setScOldVal("");
                  setScNewVal("");
                  setScCreateOpen(true);
                }}
              >
                <GitPullRequestIcon className="mr-1.5 size-3.5" />
                Propose Scope Change
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {project.scopeChanges.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No scope change requests logged. Baseline Scope Version v
                {project.scopeVersions[0]?.versionNumber ?? 1} remains active.
              </p>
            ) : (
              project.scopeChanges.map((sc) => (
                <div key={sc.id} className="space-y-2 rounded-md border p-3.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {sc.changeSource}
                      </Badge>
                      <StatusBadge status={SCOPE_CHANGE_STATUS_LABELS[sc.status]} />
                    </div>
                    {canManageExecution && sc.status === "PENDING_REVIEW" && !isLocked ? (
                      <Button
                        size="xs"
                        onClick={() => {
                          setFormError(null);
                          setReviewSc(sc);
                          setScDecision("APPROVED");
                          setScReviewNotes("");
                        }}
                      >
                        Review Request
                      </Button>
                    ) : null}
                  </div>
                  <div className="font-medium">{sc.changeReason}</div>
                  {sc.impactSummary ? (
                    <p className="text-xs text-muted-foreground">Impact: {sc.impactSummary}</p>
                  ) : null}
                  <div className="space-y-1 rounded bg-muted/30 p-2 text-xs">
                    {sc.items.map((it) => (
                      <div key={it.id}>
                        <strong>{it.changeType}:</strong> {it.oldValue} → {it.proposedValue}
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Requested by {sc.requestedByName} · {formatDateTime(sc.requestedAt)}
                    {sc.reviewedByName ? ` · Reviewed by ${sc.reviewedByName}` : ""}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LayersIcon className="size-4 text-primary" />
              Immutable Scope Version History
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {project.scopeVersions.map((sv) => (
              <div key={sv.id} className="rounded-md border p-3 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>Scope Version v{sv.versionNumber}</span>
                  <span className="text-muted-foreground">
                    Approved by {sv.approvedByName} · {formatDateTime(sv.effectiveAt)}
                  </span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {sv.items.map((it) => (
                    <li key={it.id}>
                      <strong>{it.itemTitle}:</strong> {it.itemDescription}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      </TabsContent>

      {/* UPDATES & TIMELINE TAB */}
      <TabsContent value="updates" className="space-y-4">
        <ProjectCommunicationTimelineCard
          projectId={project.id}
          contacts={project.clientContacts}
          canRecordClientInteraction={canPostSalesUpdate}
          isLocked={isLocked}
          onParentRefresh={onRefresh}
        />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Sales & Developer Updates</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                {canPostDevUpdate && !isLocked ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => openPostUpdate("DEVELOPER_UPDATE")}
                  >
                    <MessageSquarePlusIcon className="mr-1 size-3" />
                    Dev Update
                  </Button>
                ) : null}
                {canPostSalesUpdate && !isLocked ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => openPostUpdate("SALES_UPDATE")}
                  >
                    <MessageSquarePlusIcon className="mr-1 size-3" />
                    Sales Update
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {project.updates.length === 0 ? (
                <p className="text-sm text-muted-foreground">No structured updates posted yet.</p>
              ) : (
                project.updates.map((u) => (
                  <div key={u.id} className="space-y-1.5 rounded-md border p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {u.updateType === "DEVELOPER_UPDATE" ? "Developer" : "Sales"}
                        </Badge>
                        {u.hasBlocker ? (
                          <Badge variant="destructive" className="text-[10px]">
                            Blocker
                          </Badge>
                        ) : null}
                        <span className="font-semibold text-foreground">{u.title}</span>
                      </div>
                      <span className="text-muted-foreground">{formatDateTime(u.createdAt)}</span>
                    </div>
                    <p className="text-muted-foreground">{u.content}</p>
                    <div className="text-[11px] text-muted-foreground">
                      By {u.authorName} ({u.authorDesignation})
                      {u.taskCode ? ` · Task ${u.taskCode}` : ""}
                    </div>
                    {(u.comments?.length ?? 0) > 0 ? (
                      <div className="space-y-1.5 rounded bg-muted/40 p-2">
                        {u.comments!.map((c) => (
                          <div key={c.id} className="text-[11px]">
                            <span className="font-semibold text-foreground">{c.authorName}:</span>{" "}
                            <span className="text-muted-foreground">{c.content}</span>
                            <span className="ml-1.5 text-[10px] text-muted-foreground/80">
                              ({formatDateTime(c.createdAt)})
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {!isLocked && (canManageExecution || canPostDevUpdate) ? (
                      <div className="flex gap-1.5 pt-1">
                        <Input
                          value={commentDrafts[u.id] ?? ""}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          placeholder="Reply or add PM feedback..."
                          className="h-7 text-xs"
                        />
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={commentingId === u.id}
                          onClick={() => void handleAddUpdateComment(u.id)}
                        >
                          {commentingId === u.id ? "..." : "Comment"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2Icon className="size-4 text-primary" />
                Project Activity Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {project.activities.map((act) => (
                <div key={act.id} className="border-l-2 border-primary/30 pl-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {act.eventType}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTime(act.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-foreground">{act.description}</p>
                  <div className="text-[11px] text-muted-foreground">By {act.actorName}</div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* DIALOGS */}
      <Dialog open={msOpen} onOpenChange={setMsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingMsId ? "Edit Milestone" : "Create Project Milestone"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveMilestone} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Milestone Title *</Label>
              <Input required value={msTitle} onChange={(e) => setMsTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Start Date *</Label>
                <Input type="date" required value={msStart} onChange={(e) => setMsStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Deadline *</Label>
                <Input type="date" required value={msDeadline} onChange={(e) => setMsDeadline(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <select
                value={msStatus}
                onChange={(e) => setMsStatus(e.target.value as MilestoneStatus)}
                className={SELECT_CLS}
              >
                {MILESTONE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {MILESTONE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea rows={2} value={msDescription} onChange={(e) => setMsDescription(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Milestone"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={taskOpen} onOpenChange={setTaskOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Task & Dynamic Developer Split</DialogTitle>
            <DialogDescription>
              Assign one or more developers with dynamic contribution percentages summing to 100%.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTask} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="new-task-title">Task Title *</Label>
              <Input
                id="new-task-title"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="new-task-ms">Milestone</Label>
                <select
                  id="new-task-ms"
                  value={taskMilestoneId}
                  onChange={(e) => setTaskMilestoneId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">No milestone</option>
                  {project.milestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-task-parent">Parent Task (Optional)</Label>
                <select
                  id="new-task-parent"
                  value={taskParentId}
                  onChange={(e) => setTaskParentId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">Leaf / Top-level task</option>
                  {project.tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.taskCode} — {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-task-weight">Task Weight (&gt; 0) *</Label>
                <Input
                  id="new-task-weight"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={taskWeight}
                  onChange={(e) => setTaskWeight(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-task-deadline">Due Date *</Label>
                <Input
                  id="new-task-deadline"
                  type="date"
                  required
                  value={taskDeadline}
                  onChange={(e) => setTaskDeadline(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="new-task-priority">Priority</Label>
                <select
                  id="new-task-priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as PriorityLevel)}
                  className={SELECT_CLS}
                >
                  {PRIORITY_LEVELS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-task-desc">Task Description *</Label>
              <Textarea
                id="new-task-desc"
                required
                rows={3}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-task-ac">Acceptance Criteria (One per line)</Label>
              <Textarea
                id="new-task-ac"
                rows={2}
                value={taskCriteria}
                onChange={(e) => setTaskCriteria(e.target.value)}
                placeholder="API returns validated DTO&#10;Integration tests pass"
              />
            </div>

            <DynamicContributionEditor
              developers={project.candidates.developers}
              rows={taskAllocations}
              onChange={setTaskAllocations}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTaskOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  (taskAllocations.length > 0 &&
                    computeAllocationTotalBasisPoints(taskAllocations) !== 10_000)
                }
              >
                {submitting ? "Creating..." : "Create Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(allocTask)} onOpenChange={(o) => !o && setAllocTask(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Allocate Developers — {allocTask?.taskCode}
            </DialogTitle>
            <DialogDescription>
              Project Manager authority: dynamically adjust each developer&apos;s percentage share
              based on effort (active shares must total 100%).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAllocations} className="space-y-4">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <DynamicContributionEditor
              developers={project.candidates.developers}
              rows={allocRows}
              onChange={setAllocRows}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAllocTask(null)}>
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

      <Dialog open={dlvOpen} onOpenChange={setDlvOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit Deliverable</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitDeliverable} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Task *</Label>
              <select
                required
                value={dlvTaskId}
                onChange={(e) => setDlvTaskId(e.target.value)}
                className={SELECT_CLS}
              >
                {deliverableTaskOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.taskCode} — {t.title}
                  </option>
                ))}
              </select>
            </div>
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

      <Dialog open={Boolean(reviewDlv)} onOpenChange={(o) => !o && setReviewDlv(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Review Deliverable {reviewDlv?.deliverableCode}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReviewDeliverable} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Decision *</Label>
              <select
                value={reviewDecision}
                onChange={(e) =>
                  setReviewDecision(
                    e.target.value as "APPROVED" | "UNDER_REVIEW" | "REVISION_REQUIRED",
                  )
                }
                className={SELECT_CLS}
              >
                <option value="APPROVED">Approve Deliverable</option>
                <option value="UNDER_REVIEW">Mark Under Review</option>
                <option value="REVISION_REQUIRED">Request Revision</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Feedback / Review Notes *</Label>
              <Textarea
                required
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReviewDlv(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Confirm Review"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={scCreateOpen} onOpenChange={setScCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Propose Scope Change</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateScopeChange} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Change Source *</Label>
              <select
                value={scSource}
                onChange={(e) =>
                  setScSource(
                    e.target.value as
                      | "CLIENT_REQUEST"
                      | "INTERNAL_DISCOVERY"
                      | "TECHNICAL_ADJUSTMENT",
                  )
                }
                className={SELECT_CLS}
              >
                <option value="CLIENT_REQUEST">Client Request (Client-Driven)</option>
                <option value="INTERNAL_DISCOVERY">Internal Discovery</option>
                <option value="TECHNICAL_ADJUSTMENT">Technical Adjustment</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Reason *</Label>
              <Textarea required rows={2} value={scReason} onChange={(e) => setScReason(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Impact Summary</Label>
              <Input value={scImpact} onChange={(e) => setScImpact(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Change Item Title *</Label>
              <Input required value={scItemType} onChange={(e) => setScItemType(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Original Baseline</Label>
                <Input value={scOldVal} onChange={(e) => setScOldVal(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Proposed Scope *</Label>
                <Input required value={scNewVal} onChange={(e) => setScNewVal(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewSc)} onOpenChange={(o) => !o && setReviewSc(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Review Scope Change Request</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReviewScopeChange} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Decision *</Label>
              <select
                value={scDecision}
                onChange={(e) => setScDecision(e.target.value as "APPROVED" | "REJECTED")}
                className={SELECT_CLS}
              >
                <option value="APPROVED">Approve & Publish New Scope Version</option>
                <option value="REJECTED">Reject Scope Change</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Review Notes</Label>
              <Textarea rows={3} value={scReviewNotes} onChange={(e) => setScReviewNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReviewSc(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Confirm Decision"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={updOpen} onOpenChange={setUpdOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Post {updType === "DEVELOPER_UPDATE" ? "Developer Technical Update" : "Sales Update"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePostUpdate} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            {project.tasks.length > 0 ? (
              <div className="space-y-1">
                <Label>Linked Task (Optional)</Label>
                <select
                  value={updTaskId}
                  onChange={(e) => setUpdTaskId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">General Project Update</option>
                  {project.tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.taskCode} — {t.title} ({TASK_STATUS_LABELS[t.statusCode as keyof typeof TASK_STATUS_LABELS] ?? t.statusName})
                    </option>
                  ))}
                </select>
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
            {updType === "DEVELOPER_UPDATE" ? (
              <>
                <div className="space-y-1">
                  <Label>Work Completed</Label>
                  <Input value={updWorkDone} onChange={(e) => setUpdWorkDone(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Remaining Work</Label>
                  <Input value={updRemaining} onChange={(e) => setUpdRemaining(e.target.value)} />
                </div>
              </>
            ) : null}
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <Checkbox
                checked={updHasBlocker}
                onCheckedChange={(v) => setUpdHasBlocker(Boolean(v))}
              />
              <span>Flag active blocker</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUpdOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Publish Update"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
