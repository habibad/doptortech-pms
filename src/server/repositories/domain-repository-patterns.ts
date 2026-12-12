import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DbClientLike } from "@/server/repositories/base-repository";
import {
  assertCanAccessProject,
  assertCanAccessTask,
  hasPermission,
  PERMISSION_CODES,
  type AuthorizationContext,
  type PolicyAuditContext,
} from "@/server/security";

/**
 * Stage C Policy-Enforced Repository Patterns for upcoming Phase 2.4+ business modules
 * (Clients, Client Queries, Projects, Project Assignments, Tasks, Task Assignments).
 *
 * Future business repositories must compose these read-scope builders and Stage B policy assertions
 * so PostgreSQL queries remain fail-closed at both collection and single-entity boundaries.
 */

/**
 * Derives a PostgreSQL `Prisma.ProjectWhereInput` scope clause from live `AuthorizationContext`:
 * - Users holding `projects:read_all` (e.g., Admin/CEO, Project Assigner, Sales Manager, Sales Member)
 *   may query all non-deleted agency projects.
 * - Scoped members without `projects:read_all` (e.g., Developer) see ONLY projects with an active
 *   (`endedAt: null`) `ProjectAssignment` linked to their verified `employeeId`.
 */
export function buildProjectReadScopeWhere(actor: AuthorizationContext): Prisma.ProjectWhereInput {
  if (hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL)) {
    return {};
  }

  if (!actor.employeeId) {
    // Unlinked employees fail closed to zero rows.
    return { id: { in: [] } };
  }

  return {
    assignments: {
      some: {
        employeeId: actor.employeeId,
        endedAt: null,
      },
    },
  };
}

/**
 * Derives a PostgreSQL `Prisma.TaskWhereInput` scope clause matching Stage B `assertCanAccessTask`.
 */
export function buildTaskReadScopeWhere(actor: AuthorizationContext): Prisma.TaskWhereInput {
  if (hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL)) {
    return {};
  }

  if (!actor.employeeId) {
    return { id: { in: [] } };
  }

  return {
    OR: [
      {
        assignments: {
          some: {
            employeeId: actor.employeeId,
            endedAt: null,
          },
        },
      },
      {
        project: {
          assignments: {
            some: {
              employeeId: actor.employeeId,
              endedAt: null,
            },
          },
        },
      },
    ],
  };
}

/**
 * Verifies resource-level project access before executing subsequent single-project operations.
 */
export async function findAuthorizedProjectSummary(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
) {
  await assertCanAccessProject(db, actor, projectId, audit);
  return db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
      progressPercent: true,
      deadline: true,
      clientId: true,
      dealId: true,
    },
  });
}

/**
 * Verifies resource-level task access before executing subsequent single-task operations.
 */
export async function findAuthorizedTaskSummary(
  db: DbClientLike,
  actor: AuthorizationContext,
  taskId: string,
  audit?: PolicyAuditContext,
) {
  await assertCanAccessTask(db, actor, taskId, audit);
  return db.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      taskCode: true,
      projectId: true,
      title: true,
      weight: true,
      progressPercent: true,
      deadline: true,
    },
  });
}

/**
 * Safe minimal Client & ClientQuery read projections ready for Phase 2.4 CRM repositories.
 */
export const SAFE_CLIENT_SUMMARY_SELECT = {
  id: true,
  companyName: true,
  clientType: true,
  country: true,
  status: true,
} satisfies Prisma.ClientSelect;

export const SAFE_CLIENT_QUERY_SUMMARY_SELECT = {
  id: true,
  queryCode: true,
  subject: true,
  status: true,
  estimatedBudget: true,
  receivedAt: true,
  nextFollowUpAt: true,
  createdAt: true,
} satisfies Prisma.ClientQuerySelect;

export const SAFE_ACTIVE_PROJECT_ASSIGNMENT_SELECT = {
  id: true,
  projectId: true,
  employeeId: true,
  assignmentRole: true,
  assignedById: true,
  assignedAt: true,
  endedAt: true,
} satisfies Prisma.ProjectAssignmentSelect;

export const SAFE_ACTIVE_TASK_ASSIGNMENT_SELECT = {
  id: true,
  taskId: true,
  employeeId: true,
  assignedById: true,
  contributionShare: true,
  assignedAt: true,
  endedAt: true,
} satisfies Prisma.TaskAssignmentSelect;
