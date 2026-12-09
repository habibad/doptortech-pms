"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CalendarIcon, KanbanIcon, ListIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { AvatarStack } from "@/components/shared/avatar-stack";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { TaskBoard } from "@/components/tasks/task-board";
import { TaskCalendar } from "@/components/tasks/task-calendar";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PROJECT_TASKS,
  PROJECTS,
  getMemberById,
  getMilestoneById,
  getProjectById,
  type AgencyMember,
  type ProjectTask,
  type TaskBoardStatus,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default function TasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<ProjectTask[]>(PROJECT_TASKS);
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [viewMode, setViewMode] = useState<"list" | "board" | "calendar">("list");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (projectFilter !== "All" && t.projectId !== projectFilter) return false;
      if (statusFilter !== "All" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.taskCode.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (getProjectById(t.projectId)?.projectCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [tasks, search, projectFilter, statusFilter]);

  const handleStatusChange = (taskId: string, nextStatus: TaskBoardStatus) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: nextStatus,
              progress: nextStatus === "Approved / Completed" ? 100 : t.progress,
            }
          : t,
      ),
    );
    toast.success(`Task moved to "${nextStatus}" in local UI state.`);
  };

  const columns: DataTableColumn<ProjectTask>[] = [
    {
      key: "taskCode",
      header: "Task ID",
      sortValue: (row) => row.taskCode,
      cell: (row) => (
        <Link
          href={`/tasks/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.taskCode}
        </Link>
      ),
    },
    {
      key: "title",
      header: "Task Title",
      sortValue: (row) => row.title,
      cell: (row) => <span className="font-medium text-foreground">{row.title}</span>,
    },
    {
      key: "project",
      header: "Project / Milestone",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        const ms = getMilestoneById(row.milestoneId);
        return (
          <div className="text-xs">
            <div className="font-mono font-medium">{prj?.projectCode}</div>
            <div className="max-w-[180px] truncate text-muted-foreground">{ms?.title}</div>
          </div>
        );
      },
    },
    {
      key: "assignee",
      header: "Assignees",
      cell: (row) => {
        const members = row.assigneeIds
          .map((id) => getMemberById(id))
          .filter((m): m is AgencyMember => Boolean(m));
        return <AvatarStack members={members} max={3} size="xs" />;
      },
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (row) => row.priority,
      cell: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "weight",
      header: "Weight",
      sortValue: (row) => row.weight,
      cell: (row) => <span className="font-medium tabular-nums">{row.weight}</span>,
    },
    {
      key: "deadline",
      header: "Deadline",
      sortValue: (row) => row.deadline,
      cell: (row) => <span className="whitespace-nowrap text-xs">{formatDate(row.deadline)}</span>,
    },
    {
      key: "progress",
      header: "Progress",
      sortValue: (row) => row.progress,
      cell: (row) => (
        <div className="w-24">
          <ProgressIndicator value={row.progress} />
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Tasks & Issues"
        description="Milestone-linked engineering tasks with weighted contribution tracking and review states."
        actions={
          <Button variant="outline" size="sm" render={<Link href="/tasks/calendar" />}>
            <CalendarIcon className="mr-1.5 size-3.5" />
            Full Calendar
          </Button>
        }
      />

      <FilterToolbar
        actions={
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              variant={viewMode === "list" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("list")}
            >
              <ListIcon className="mr-1 size-3.5" />
              List
            </Button>
            <Button
              variant={viewMode === "board" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("board")}
            >
              <KanbanIcon className="mr-1 size-3.5" />
              Board
            </Button>
            <Button
              variant={viewMode === "calendar" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("calendar")}
            >
              <CalendarIcon className="mr-1 size-3.5" />
              Calendar
            </Button>
          </div>
        }
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search task code or title..." />
        <Select value={projectFilter} onValueChange={(v) => v && setProjectFilter(v)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Project">
              {projectFilter === "All"
                ? "All Projects"
                : getProjectById(projectFilter)?.projectCode ?? projectFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Projects</SelectItem>
            {PROJECTS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.projectCode}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Statuses</SelectItem>
            {[
              "To Do",
              "In Progress",
              "Submitted / Under Review",
              "Revision Required",
              "Approved / Completed",
              "Blocked",
            ].map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      {viewMode === "list" ? (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(row) => row.id}
          onRowClick={(row) => router.push(`/tasks/${row.id}`)}
        />
      ) : viewMode === "board" ? (
        <TaskBoard tasks={filtered} onStatusChange={handleStatusChange} />
      ) : (
        <TaskCalendar />
      )}
    </PageContainer>
  );
}
