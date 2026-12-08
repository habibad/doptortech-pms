"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeftIcon, CheckSquareIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DELIVERABLES,
  getMemberById,
  getMilestoneById,
  getProjectById,
  getTaskById,
  type TaskBoardStatus,
  type TaskComment,
} from "@/data";
import { formatDate, formatDateTime } from "@/lib/utils";

const STATUS_OPTIONS: TaskBoardStatus[] = [
  "To Do",
  "In Progress",
  "Submitted / Under Review",
  "Revision Required",
  "Approved / Completed",
  "Blocked",
];

export default function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const initialTask = getTaskById(id);

  const [status, setStatus] = useState<TaskBoardStatus>(initialTask?.status ?? "To Do");
  const [comments, setComments] = useState<TaskComment[]>(initialTask?.comments ?? []);
  const [newComment, setNewComment] = useState("");

  if (!initialTask) {
    return (
      <PageContainer>
        <EmptyState
          title="Task not found"
          action={
            <Button variant="outline" render={<Link href="/tasks" />}>
              Back to Tasks
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const project = getProjectById(initialTask.projectId);
  const milestone = getMilestoneById(initialTask.milestoneId);
  const taskDeliverables = DELIVERABLES.filter((d) => d.taskId === initialTask.id);

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    setComments((prev) => [
      ...prev,
      {
        id: `tc-${Date.now()}`,
        employeeId: "emp-fahim",
        comment: newComment.trim(),
        createdAt: new Date().toISOString(),
      },
    ]);
    setNewComment("");
    toast.success("Comment added in temporary demo state.");
  };

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Tasks &amp; Issues
        </Link>
      </div>

      <PageHeader
        title={`${initialTask.taskCode} — ${initialTask.title}`}
        description={`${project?.projectCode ?? ""} · ${milestone?.title ?? ""}`}
        badge={
          <div className="flex items-center gap-1.5">
            <PriorityBadge priority={initialTask.priority} />
            <StatusBadge status={status} />
          </div>
        }
        actions={
          <Select
            value={status}
            onValueChange={(v) => {
              if (v) {
                setStatus(v as TaskBoardStatus);
                toast.success(`Status updated to "${v}" (demo state).`);
              }
            }}
          >
            <SelectTrigger className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((st) => (
                <SelectItem key={st} value={st}>
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Description &amp; Acceptance Criteria</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="leading-relaxed text-foreground">{initialTask.description}</p>
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                <div className="text-xs font-semibold">Acceptance Criteria</div>
                <ul className="space-y-1.5">
                  {initialTask.acceptanceCriteria.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-foreground">
                      <CheckSquareIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Comments ({comments.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {comments.map((c) => {
                const author = getMemberById(c.employeeId);
                return (
                  <div key={c.id} className="flex items-start gap-3 rounded-lg border p-3">
                    <UserAvatar member={author} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{author?.name}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {formatDateTime(c.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-foreground">{c.comment}</p>
                    </div>
                  </div>
                );
              })}

              <form onSubmit={handleAddComment} className="space-y-2">
                <Textarea
                  rows={2}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Write a task comment (local demo state)..."
                />
                <Button type="submit" size="sm">
                  Post Comment
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Related Deliverables ({taskDeliverables.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {taskDeliverables.length === 0 ? (
                <p className="text-xs text-muted-foreground">No deliverables submitted for this task yet.</p>
              ) : (
                taskDeliverables.map((del) => (
                  <Link
                    key={del.id}
                    href={`/deliverables/${del.id}`}
                    className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
                  >
                    <div>
                      <span className="font-mono text-xs font-semibold text-primary">
                        {del.deliverableCode} (v{del.versionNumber})
                      </span>
                      <div className="text-sm font-medium">{del.title}</div>
                    </div>
                    <StatusBadge status={del.status} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Task Metadata</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Project</span>
                <Link href={`/projects/${project?.id}`} className="font-mono font-semibold text-primary">
                  {project?.projectCode}
                </Link>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Milestone</span>
                <Link href={`/milestones/${milestone?.id}`} className="font-medium hover:underline">
                  {milestone?.title}
                </Link>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Task Weight</span>
                <Badge variant="secondary">{initialTask.weight} pts</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Deadline</span>
                <span className="font-medium">{formatDate(initialTask.deadline)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Assigned By (PM)</span>
                <span className="font-medium">{getMemberById(initialTask.assignedById)?.name}</span>
              </div>
              <ProgressIndicator value={initialTask.progress} label="Progress" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Assigned Developers &amp; Contribution Share</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {initialTask.contributionShares.map((share) => {
                const dev = getMemberById(share.employeeId);
                return (
                  <div key={share.employeeId} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <UserAvatar member={dev} size="xs" />
                      <span className="font-medium">{dev?.name}</span>
                    </div>
                    <Badge variant="outline">{share.sharePercent}%</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Status History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {initialTask.statusHistory.length === 0 ? (
                <p className="text-muted-foreground">No status transitions logged yet.</p>
              ) : (
                initialTask.statusHistory.map((h) => (
                  <div key={h.id} className="rounded border p-2">
                    <div className="font-medium">
                      {h.oldStatus} → {h.newStatus}
                    </div>
                    <p className="text-muted-foreground">{h.remarks}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {getMemberById(h.changedById)?.name} · {formatDateTime(h.changedAt)}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
