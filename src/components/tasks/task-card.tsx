"use client";

import Link from "next/link";
import { CalendarIcon } from "lucide-react";
import { AvatarStack } from "@/components/shared/avatar-stack";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import {
  getMemberById,
  getMilestoneById,
  getProjectById,
  type AgencyMember,
  type ProjectTask,
  type TaskBoardStatus,
} from "@/data";
import { formatDate } from "@/lib/utils";

const BOARD_STATUSES: TaskBoardStatus[] = [
  "To Do",
  "In Progress",
  "Submitted / Under Review",
  "Revision Required",
  "Approved / Completed",
  "Blocked",
];

export function TaskCard({
  task,
  onStatusChange,
}: {
  task: ProjectTask;
  onStatusChange?: (taskId: string, nextStatus: TaskBoardStatus) => void;
}) {
  const project = getProjectById(task.projectId);
  const milestone = getMilestoneById(task.milestoneId);
  const assignees = task.assigneeIds
    .map((id) => getMemberById(id))
    .filter((m): m is AgencyMember => Boolean(m));

  return (
    <Card className="transition-colors hover:border-primary/40">
      <CardContent className="space-y-2.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={`/tasks/${task.id}`}
            className="font-mono text-[11px] font-semibold text-primary hover:underline"
          >
            {task.taskCode}
          </Link>
          <PriorityBadge priority={task.priority} />
        </div>

        <Link
          href={`/tasks/${task.id}`}
          className="line-clamp-2 block text-xs font-semibold text-foreground hover:text-primary"
        >
          {task.title}
        </Link>

        <div className="text-[11px] text-muted-foreground">
          {project?.projectCode} · {milestone?.title ?? "Milestone"}
        </div>

        <ProgressIndicator value={task.progress} showPercent />

        <div className="flex items-center justify-between pt-1">
          <AvatarStack members={assignees} max={3} size="xs" />
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <CalendarIcon className="size-3" />
            {formatDate(task.deadline)}
          </span>
        </div>

        {onStatusChange ? (
          <Select
            value={task.status}
            onValueChange={(v) => v && onStatusChange(task.id, v as TaskBoardStatus)}
          >
            <SelectTrigger className="h-7 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BOARD_STATUSES.map((st) => (
                <SelectItem key={st} value={st} className="text-xs">
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </CardContent>
    </Card>
  );
}
