"use client";

import { TaskCard } from "@/components/tasks/task-card";
import { Badge } from "@/components/ui/badge";
import type { ProjectTask, TaskBoardStatus } from "@/data";

const BOARD_COLUMNS: TaskBoardStatus[] = [
  "To Do",
  "In Progress",
  "Submitted / Under Review",
  "Revision Required",
  "Approved / Completed",
  "Blocked",
];

export function TaskBoard({
  tasks,
  onStatusChange,
}: {
  tasks: ProjectTask[];
  onStatusChange: (taskId: string, nextStatus: TaskBoardStatus) => void;
}) {
  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {BOARD_COLUMNS.map((status) => {
        const colTasks = tasks.filter((t) => t.status === status);
        return (
          <div
            key={status}
            className="flex w-72 shrink-0 flex-col rounded-lg border bg-muted/30 p-2.5"
          >
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-foreground">{status}</span>
              <Badge variant="secondary" className="text-[10px]">
                {colTasks.length}
              </Badge>
            </div>
            <div className="space-y-2.5">
              {colTasks.length === 0 ? (
                <div className="rounded-md border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No tasks
                </div>
              ) : (
                colTasks.map((task) => (
                  <TaskCard key={task.id} task={task} onStatusChange={onStatusChange} />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
