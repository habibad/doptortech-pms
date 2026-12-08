import { CLIENT_QUERIES } from "./queries.data";
import { PROJECTS } from "./projects.data";
import { PROJECT_TASKS } from "./tasks.data";
import { MILESTONES } from "./milestones.data";

export interface DashboardKpiSummary {
  totalProjects: number;
  activeProjects: number;
  projectsInProgress: number;
  projectsDelivered: number;
  pendingTasks: number;
  overdueTasks: number;
  activeClientQueries: number;
  projectsOnHold: number;
}

export function getDashboardKpiSummary(): DashboardKpiSummary {
  const referenceDate = "2026-12-08";

  return {
    totalProjects: PROJECTS.length,
    activeProjects: PROJECTS.filter(
      (p) => !["Delivered", "Cancelled", "On Hold"].includes(p.status),
    ).length,
    projectsInProgress: PROJECTS.filter((p) => p.status === "In Progress").length,
    projectsDelivered: PROJECTS.filter((p) => p.status === "Delivered").length,
    pendingTasks: PROJECT_TASKS.filter((t) => t.status !== "Approved / Completed").length,
    overdueTasks: PROJECT_TASKS.filter(
      (t) => t.status !== "Approved / Completed" && t.deadline < referenceDate,
    ).length,
    activeClientQueries: CLIENT_QUERIES.filter(
      (q) => !["Won", "Lost"].includes(q.status),
    ).length,
    projectsOnHold: PROJECTS.filter((p) => p.status === "On Hold").length,
  };
}

export function getTaskStatusDistribution() {
  const counts = new Map<string, number>();
  for (const task of PROJECT_TASKS) {
    counts.set(task.status, (counts.get(task.status) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
}

export function getUpcomingMilestonesSummary() {
  return MILESTONES.slice(0, 5);
}
