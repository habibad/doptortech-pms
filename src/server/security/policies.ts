import "server-only";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { DbClientLike } from "@/server/auth/audit";
import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  recordAuthorizationDenied,
} from "@/server/security/authorization";
import { PERMISSION_CODES, type AuthorizationContext } from "@/server/security/permissions";

export interface PolicyAuditContext {
  ipAddress?: string | null;
}

/**
 * Enforces Project Launch authority (`projects:launch` + `projects:assign_managers`).
 * When `dealId` is supplied, validates the deal exists and is `CONFIRMED`.
 */
export async function assertCanLaunchProject(
  db: DbClientLike,
  actor: AuthorizationContext,
  dealId?: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (
    !hasAllPermissions(actor, [
      PERMISSION_CODES.PROJECTS_LAUNCH,
      PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
    ])
  ) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: dealId ? "DEAL" : "PROJECT",
      entityId: dealId,
      ipAddress: audit?.ipAddress,
      operation: "project_launch",
      required: [PERMISSION_CODES.PROJECTS_LAUNCH, PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS],
    });
    throw new ForbiddenError("Only an authorized Project Assigner or Admin can launch projects.");
  }

  if (dealId) {
    const deal = await db.deal.findUnique({
      where: { id: dealId },
      select: { id: true, status: true },
    });
    if (!deal) {
      throw new NotFoundError("Confirmed deal not found.");
    }
    if (deal.status !== "CONFIRMED") {
      throw new ConflictError("Only confirmed deals can be launched as projects.");
    }
  }
}

/**
 * Enforces authority to assign Project Managers & Sales Managers (`projects:assign_managers`).
 */
export async function assertCanAssignManagers(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId?: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_project_managers",
      required: [PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS],
    });
    throw new ForbiddenError("You do not have permission to assign Project or Sales Managers.");
  }
}

/**
 * Enforces Developer assignment authority (Primary, Secondary, and Additional Developers):
 * - Must hold `projects:assign_developers` (rejects `PROJECT_ASSIGNER`, `SALES_MANAGER`, `SALES_MEMBER`, `DEVELOPER`).
 * - Unless holding `system:manage`, the actor must be actively assigned as `PROJECT_MANAGER` on `projectId`.
 */
export async function assertCanAssignDevelopers(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_developers",
      required: [PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS],
    });
    throw new ForbiddenError("Only the assigned Project Manager may assign Developers.");
  }

  const projectExists = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!projectExists) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (!actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_developers_employee_missing",
    });
    throw new ForbiddenError("Employee profile is required for project developer assignment.");
  }

  const activePmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: "PROJECT_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });

  if (!activePmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_developers_not_project_pm",
    });
    throw new ForbiddenError(
      "You must be the active Project Manager on this project to assign Developers.",
    );
  }
}

/**
 * Enforces Sales Member assignment authority (`projects:assign_sales_member`).
 * Non-system-admin Sales Managers must hold an active `SALES_MANAGER` assignment on `projectId`.
 */
export async function assertCanAssignSalesMember(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_sales_member",
      required: [PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER],
    });
    throw new ForbiddenError("Only an authorized Sales Manager may assign Sales Members.");
  }

  const projectExists = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!projectExists) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Employee profile is required to assign a Sales Member.");
  }

  const activeSmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: "SALES_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });

  if (!activeSmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "assign_sales_member_not_project_sm",
    });
    throw new ForbiddenError(
      "You must be the active Sales Manager on this project to assign a Sales Member.",
    );
  }
}

/**
 * Enforces Initial Client Sales Brief verification authority (`projects:verify_sales_brief`).
 */
export async function assertCanVerifySalesBrief(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "verify_sales_brief",
      required: [PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF],
    });
    throw new ForbiddenError("Only an authorized Sales Manager may verify Sales Briefs.");
  }

  const projectExists = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!projectExists) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Employee profile is required to verify a Sales Brief.");
  }

  const activeSmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: "SALES_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });

  if (!activeSmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "verify_sales_brief_not_project_sm",
    });
    throw new ForbiddenError(
      "You must be the active Sales Manager on this project to verify the Sales Brief.",
    );
  }
}

/**
 * Enforces Project visibility:
 * - Users holding `projects:read_all` (including `SALES_MEMBER` per approved workflow) may access all projects.
 * - Other roles (`DEVELOPER`) are strictly scoped to projects with an active `ProjectAssignment` or `TaskAssignment`.
 */
export async function assertCanAccessProject(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL)) {
    return;
  }

  if (actor.employeeId) {
    const [projectAssignment, taskAssignment] = await Promise.all([
      db.projectAssignment.findFirst({
        where: {
          projectId,
          employeeId: actor.employeeId,
          endedAt: null,
        },
        select: { id: true },
      }),
      db.taskAssignment.findFirst({
        where: {
          employeeId: actor.employeeId,
          endedAt: null,
          task: { projectId },
        },
        select: { id: true },
      }),
    ]);

    if (projectAssignment || taskAssignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: "project_access",
  });
  throw new ForbiddenError("You are not assigned to access this project.");
}

/**
 * Enforces Task resource access:
 * - Management (`tasks:manage`) grants project-level task administration (scoped to PM assignment unless `system:manage`).
 * - Agency read (`projects:read_all`) allows read access when `forMutation` is false.
 * - Developers are strictly scoped to tasks where they hold an active `TaskAssignment`.
 */
export async function assertCanAccessTask(
  db: DbClientLike,
  actor: AuthorizationContext,
  taskId: string,
  options: { forMutation?: boolean } & PolicyAuditContext = {},
): Promise<void> {
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true },
  });

  if (!task) {
    throw new NotFoundError("Task not found.");
  }

  if (options.forMutation) {
    if (!hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE)) {
      await recordAuthorizationDenied(db, {
        actorId: actor.userId,
        entityType: "TASK",
        entityId: taskId,
        ipAddress: options.ipAddress,
        operation: "task_mutation",
        required: [PERMISSION_CODES.TASKS_MANAGE],
      });
      throw new ForbiddenError("You do not have permission to manage tasks.");
    }

    if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
      return;
    }

    if (actor.employeeId) {
      const pmOnProject = await db.projectAssignment.findFirst({
        where: {
          projectId: task.projectId,
          employeeId: actor.employeeId,
          assignmentRole: "PROJECT_MANAGER",
          endedAt: null,
        },
        select: { id: true },
      });
      if (pmOnProject) {
        return;
      }
    }

    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "TASK",
      entityId: taskId,
      ipAddress: options.ipAddress,
      operation: "task_mutation_not_project_pm",
    });
    throw new ForbiddenError("You must be the active Project Manager on this project to manage tasks.");
  }

  if (
    hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL)
  ) {
    return;
  }

  if (actor.employeeId) {
    const activeTaskAssignment = await db.taskAssignment.findFirst({
      where: {
        taskId,
        employeeId: actor.employeeId,
        endedAt: null,
      },
      select: { id: true },
    });

    if (activeTaskAssignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "TASK",
    entityId: taskId,
    ipAddress: options.ipAddress,
    operation: "task_read_unassigned",
  });
  throw new ForbiddenError("You are not assigned to this task.");
}

/**
 * Enforces Deliverable submission (`deliverables:submit` + active task assignment unless `system:manage`).
 */
export async function assertCanSubmitDeliverable(
  db: DbClientLike,
  actor: AuthorizationContext,
  taskId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.DELIVERABLES_SUBMIT)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "TASK",
      entityId: taskId,
      ipAddress: audit?.ipAddress,
      operation: "deliverable_submit",
      required: [PERMISSION_CODES.DELIVERABLES_SUBMIT],
    });
    throw new ForbiddenError("You do not have permission to submit deliverables.");
  }

  const task = await db.task.findUnique({
    where: { id: taskId },
    select: { id: true },
  });
  if (!task) {
    throw new NotFoundError("Task not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (actor.employeeId) {
    const activeTaskAssignment = await db.taskAssignment.findFirst({
      where: {
        taskId,
        employeeId: actor.employeeId,
        endedAt: null,
      },
      select: { id: true },
    });

    if (activeTaskAssignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "TASK",
    entityId: taskId,
    ipAddress: audit?.ipAddress,
    operation: "deliverable_submit_unassigned",
  });
  throw new ForbiddenError("You must be assigned to this task to submit deliverables.");
}

/**
 * Enforces DB-driven session revocation authority:
 * Callers may revoke their own sessions, or actors holding PostgreSQL `system:manage` permission
 * may revoke another user's session. Prohibits hardcoded role bypasses.
 */
export async function assertCanRevokeSession(
  db: DbClientLike,
  actor: AuthorizationContext,
  targetUserId: string,
  targetSessionId: string,
  audit?: PolicyAuditContext,
): Promise<{ isSelf: boolean }> {
  const isSelf = actor.userId === targetUserId;
  if (isSelf) {
    return { isSelf: true };
  }

  if (!hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "USER_SESSION",
      entityId: targetSessionId,
      ipAddress: audit?.ipAddress,
      operation: "session_revoke_cross_user",
      required: [PERMISSION_CODES.SYSTEM_MANAGE],
    });
    throw new ForbiddenError("You are not authorized to revoke another user's session.");
  }

  return { isSelf: false };
}

/**
 * Enforces Sales Member assignment authority on a ClientQuery (`queries:assign`).
 * Requires an active employee profile and verified query existence.
 */
export async function assertCanAssignQuerySales(
  db: DbClientLike,
  actor: AuthorizationContext,
  queryId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.QUERIES_ASSIGN)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      ipAddress: audit?.ipAddress,
      operation: "query_assign_sales",
      required: [PERMISSION_CODES.QUERIES_ASSIGN],
    });
    throw new ForbiddenError("Only an authorized Sales Manager or Admin may assign queries.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to assign a Sales Member.");
  }

  const query = await db.clientQuery.findUnique({
    where: { id: queryId },
    select: { id: true },
  });
  if (!query) {
    throw new NotFoundError("Client query not found.");
  }
}

/**
 * Enforces resource-level mutation access on a ClientQuery (editing query, status, proposals, negotiations, deal conversion).
 * - Requires `queries:create`.
 * - Actors holding `queries:assign` or `system:manage` can manage any query.
 * - A Sales Member without `queries:assign` can manage unassigned queries or queries actively assigned to them,
 *   preventing IDOR modification of another Sales Member's assigned pipeline opportunities.
 */
export async function assertCanMutateQuery(
  db: DbClientLike,
  actor: AuthorizationContext,
  queryId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.QUERIES_CREATE)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      ipAddress: audit?.ipAddress,
      operation: "query_mutate_permission",
      required: [PERMISSION_CODES.QUERIES_CREATE],
    });
    throw new ForbiddenError("You do not have permission to modify sales pipeline records.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to perform sales operations.");
  }

  const query = await db.clientQuery.findUnique({
    where: { id: queryId },
    select: { id: true },
  });
  if (!query) {
    throw new NotFoundError("Client query not found.");
  }

  if (
    hasPermission(actor, PERMISSION_CODES.QUERIES_ASSIGN) ||
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)
  ) {
    return;
  }

  const activeAssignment = await db.queryAssignment.findFirst({
    where: {
      queryId,
      assignmentStatus: "ACTIVE",
      endedAt: null,
    },
    select: { employeeId: true },
  });

  if (activeAssignment && activeAssignment.employeeId !== actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      ipAddress: audit?.ipAddress,
      operation: "query_mutate_unassigned_idor",
    });
    throw new ForbiddenError("You are not the assigned Sales Member for this query.");
  }
}

/**
 * Enforces Project Manager execution authority on a project (`tasks:manage`).
 * Non-system-admin actors must be the active `PROJECT_MANAGER` assigned on `projectId`.
 */
export async function assertCanManageProjectExecution(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_execution_manage",
      required: [PERMISSION_CODES.TASKS_MANAGE],
    });
    throw new ForbiddenError("Only an authorized Project Manager may manage milestones, tasks, or scope.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to manage project execution.");
  }

  const pmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: "PROJECT_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });

  if (!pmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_execution_not_pm",
    });
    throw new ForbiddenError(
      "You must be the active Project Manager on this project to manage milestones, tasks, or scope.",
    );
  }
}

/**
 * Enforces authority to escalate a project to High Priority (`PROJECT_MANAGER`, `SALES_MANAGER`,
 * `SALES_MEMBER`, or `ADMIN_CEO`). Developers and Project Assigners cannot escalate project priority.
 */
export async function assertCanEscalateProjectHighPriority(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  const hasAuthorizedRole = actor.roles.some((r) =>
    r === "ADMIN_CEO" ||
    r === "PROJECT_MANAGER" ||
    r === "SALES_MANAGER" ||
    r === "SALES_MEMBER",
  );

  if (!hasAuthorizedRole) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_high_priority_escalate",
    });
    throw new ForbiddenError(
      "Only a Project Manager, Sales Manager, Sales Member, or Admin / CEO may escalate a project to High Priority.",
    );
  }

  if (actor.roles.includes("ADMIN_CEO") || hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (
    (actor.roles.includes("SALES_MEMBER") || actor.roles.includes("SALES_MANAGER")) &&
    hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL)
  ) {
    return;
  }

  const activeAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"] },
      endedAt: null,
    },
    select: { id: true },
  });

  if (!activeAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_high_priority_escalate_not_assigned",
    });
    throw new ForbiddenError(
      "You must be an active Project Manager, Sales Manager, or Sales Member on this project to escalate priority.",
    );
  }
}

/**
 * Enforces Developer Acknowledgement authority for active High Priority escalations:
 * only active Developers (`PRIMARY_DEVELOPER`, `SECONDARY_DEVELOPER`, `ADDITIONAL_DEVELOPER`) on the project.
 */
export async function assertCanAcknowledgeProjectHighPriority(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  const devAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: {
        in: ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"],
      },
      endedAt: null,
    },
    select: { id: true },
  });

  if (!devAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_high_priority_acknowledge_not_dev",
    });
    throw new ForbiddenError(
      "Only active assigned Developers on this project may submit High Priority acknowledgement.",
    );
  }
}

/**
 * Enforces High Priority Resolution authority: strictly `SALES_MEMBER`, `SALES_MANAGER`, or `ADMIN_CEO`.
 */
export async function assertCanResolveProjectHighPriority(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  const canResolve = actor.roles.some(
    (r) => r === "SALES_MEMBER" || r === "SALES_MANAGER" || r === "ADMIN_CEO",
  );

  if (!canResolve) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_high_priority_resolve_forbidden",
    });
    throw new ForbiddenError(
      "Only a Sales Member, Sales Manager, or Admin / CEO may resolve a High Priority escalation.",
    );
  }
}

/**
 * Enforces task progress/work mutation authority (`assertCanWorkOnTask`).
 * - Active Project Manager (holding `tasks:manage`) returns `{ canManageTasks: true }`.
 * - Assigned Developer (holding `deliverables:submit` + active `TaskAssignment`) returns `{ canManageTasks: false }`.
 */
export async function assertCanWorkOnTask(
  db: DbClientLike,
  actor: AuthorizationContext,
  taskId: string,
  audit?: PolicyAuditContext,
): Promise<{ canManageTasks: boolean; projectId: string }> {
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true },
  });
  if (!task) {
    throw new NotFoundError("Task not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to update tasks.");
  }

  if (hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE)) {
    if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
      return { canManageTasks: true, projectId: task.projectId };
    }

    const pmAssignment = await db.projectAssignment.findFirst({
      where: {
        projectId: task.projectId,
        employeeId: actor.employeeId,
        assignmentRole: "PROJECT_MANAGER",
        endedAt: null,
      },
      select: { id: true },
    });

    if (pmAssignment) {
      return { canManageTasks: true, projectId: task.projectId };
    }
  }

  if (hasPermission(actor, PERMISSION_CODES.DELIVERABLES_SUBMIT)) {
    const taskAssignment = await db.taskAssignment.findFirst({
      where: {
        taskId,
        employeeId: actor.employeeId,
        endedAt: null,
      },
      select: { id: true },
    });
    if (taskAssignment) {
      return { canManageTasks: false, projectId: task.projectId };
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "TASK",
    entityId: taskId,
    ipAddress: audit?.ipAddress,
    operation: "task_work_unauthorized",
  });
  throw new ForbiddenError("You are not authorized to update progress on this task.");
}

/**
 * Enforces Deliverable review authority (`deliverables:review`):
 * - Submitter cannot approve or review their own deliverable.
 * - Non-system-admin reviewers must be the active `PROJECT_MANAGER` on the deliverable's project.
 */
export async function assertCanReviewDeliverable(
  db: DbClientLike,
  actor: AuthorizationContext,
  deliverableId: string,
  audit?: PolicyAuditContext,
): Promise<{ projectId: string; taskId: string }> {
  if (!hasPermission(actor, PERMISSION_CODES.DELIVERABLES_REVIEW)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "DELIVERABLE",
      entityId: deliverableId,
      ipAddress: audit?.ipAddress,
      operation: "deliverable_review_permission",
      required: [PERMISSION_CODES.DELIVERABLES_REVIEW],
    });
    throw new ForbiddenError("Only an authorized Project Manager or Admin may review deliverables.");
  }

  const deliverable = await db.deliverable.findUnique({
    where: { id: deliverableId },
    select: { id: true, projectId: true, taskId: true, submittedById: true },
  });
  if (!deliverable) {
    throw new NotFoundError("Deliverable not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to review deliverables.");
  }

  if (deliverable.submittedById === actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "DELIVERABLE",
      entityId: deliverableId,
      ipAddress: audit?.ipAddress,
      operation: "deliverable_self_review_blocked",
    });
    throw new ForbiddenError("Submitters cannot approve or review their own deliverable.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return { projectId: deliverable.projectId, taskId: deliverable.taskId };
  }

  const pmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId: deliverable.projectId,
      employeeId: actor.employeeId,
      assignmentRole: "PROJECT_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });
  if (!pmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "DELIVERABLE",
      entityId: deliverableId,
      ipAddress: audit?.ipAddress,
      operation: "deliverable_review_not_project_pm",
    });
    throw new ForbiddenError("You must be the active Project Manager on this project to review deliverables.");
  }

  return { projectId: deliverable.projectId, taskId: deliverable.taskId };
}

/**
 * Enforces Initial Client Sales Brief creation/revision authority (`ProjectSalesBrief`):
 * Allows active assigned `SALES_MEMBER` / `SALES_MANAGER` on `projectId`, or `system:manage`.
 */
export async function assertCanManageSalesBrief(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to prepare Sales Briefs.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  const hasSalesAuthority =
    hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF) ||
    hasPermission(actor, PERMISSION_CODES.QUERIES_CREATE);

  if (hasSalesAuthority) {
    const salesAssignment = await db.projectAssignment.findFirst({
      where: {
        projectId,
        employeeId: actor.employeeId,
        assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
        endedAt: null,
      },
      select: { id: true },
    });
    if (salesAssignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: "sales_brief_create_unauthorized",
  });
  throw new ForbiddenError(
    "Only the assigned Sales Member, Sales Manager, or Admin may prepare the Sales Brief.",
  );
}

/**
 * Enforces internal Client Approval recording against `ClientContact`.
 * Strictly rejects Developers and non-project employees without `system:manage`.
 */
export async function assertCanRecordClientApproval(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to record client approval.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  const hasProjectLeadPerm =
    hasPermission(actor, PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF) ||
    hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT);

  if (hasProjectLeadPerm) {
    const assignment = await db.projectAssignment.findFirst({
      where: {
        projectId,
        employeeId: actor.employeeId,
        assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"] },
        endedAt: null,
      },
      select: { id: true },
    });
    if (assignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: "client_approval_record_unauthorized",
  });
  throw new ForbiddenError(
    "Only an assigned Project Manager, Sales Manager, Sales Member, or Admin may record client approval.",
  );
}

/**
 * Enforces Final Project Delivery Confirmation (`projects:confirm_delivery`).
 * Strictly distinct from Client Approval and forbidden to Developers/Sales Members.
 */
export async function assertCanConfirmDelivery(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_confirm_delivery",
      required: [PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY],
    });
    throw new ForbiddenError("Only an authorized Project Manager or Admin may confirm final delivery.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to confirm delivery.");
  }

  const pmAssignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: "PROJECT_MANAGER",
      endedAt: null,
    },
    select: { id: true },
  });

  if (!pmAssignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "project_confirm_delivery_not_pm",
    });
    throw new ForbiddenError(
      "You must be the active Project Manager on this project to confirm final delivery.",
    );
  }
}

/**
 * Enforces ProjectUpdate authoring by role:
 * - `DEVELOPER_UPDATE`: active PM or assigned Developer on project (or `system:manage`).
 * - `SALES_UPDATE`: active Sales Manager / Sales Member on project (or `system:manage`).
 */
export async function assertCanPostProjectUpdate(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  updateType: "DEVELOPER_UPDATE" | "SALES_UPDATE",
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to post project updates.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  const allowedRoles =
    updateType === "DEVELOPER_UPDATE"
      ? (["PROJECT_MANAGER", "PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"] as const)
      : (["SALES_MANAGER", "SALES_MEMBER"] as const);

  const assignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: { in: [...allowedRoles] },
      endedAt: null,
    },
    select: { id: true },
  });

  if (assignment) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: `project_update_${updateType.toLowerCase()}_unauthorized`,
  });
  throw new ForbiddenError(
    updateType === "DEVELOPER_UPDATE"
      ? "Only assigned project Developers or Project Manager may post technical updates."
      : "Only assigned project Sales Members or Sales Manager may post sales updates.",
  );
}

/**
 * Enforces ProjectUpdate commenting authority:
 * Admin (`system:manage`), assigned active Project Manager, Sales Manager, or active Developers
 * included on the project (either project assignment or task assignment).
 */
export async function assertCanCommentProjectUpdate(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to comment on project updates.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  const [projectAssignment, taskAssignment] = await Promise.all([
    db.projectAssignment.findFirst({
      where: {
        projectId,
        employeeId: actor.employeeId,
        assignmentRole: {
          in: [
            "PROJECT_MANAGER",
            "SALES_MANAGER",
            "PRIMARY_DEVELOPER",
            "SECONDARY_DEVELOPER",
            "ADDITIONAL_DEVELOPER",
          ],
        },
        endedAt: null,
      },
      select: { id: true },
    }),
    db.taskAssignment.findFirst({
      where: {
        employeeId: actor.employeeId,
        task: { projectId },
      },
      select: { id: true },
    }),
  ]);

  if (projectAssignment || taskAssignment) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: "project_update_comment_unauthorized",
  });
  throw new ForbiddenError(
    "Only assigned Project Managers, Sales Managers, or included Developers may comment on project updates.",
  );
}

/**
 * Enforces Scope Change Request proposal authority (PM, Sales Manager, or Sales Member on project, or Admin).
 */
export async function assertCanRequestScopeChange(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to request a scope change.");
  }

  if (hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)) {
    return;
  }

  const assignment = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER", "SALES_MEMBER"] },
      endedAt: null,
    },
    select: { id: true },
  });

  if (!assignment) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "scope_change_request_unauthorized",
    });
    throw new ForbiddenError(
      "Only an assigned Project Manager, Sales Manager, Sales Member, or Admin may propose scope changes.",
    );
  }
}

/**
 * Checks whether actor holds Sales Manager / Admin oversight for handovers & sales communications.
 */
function hasSalesOversight(actor: AuthorizationContext): boolean {
  return (
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER)
  );
}

/**
 * Enforces Shift Handover creation authority (`handovers:submit`):
 * - Admin / Sales Manager oversight may initiate handovers on active agency projects.
 * - Sales Members may only initiate handovers for projects they are actively assigned to.
 */
export async function assertCanAuthorHandover(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "handover_author_forbidden",
      required: [PERMISSION_CODES.HANDOVERS_SUBMIT],
    });
    throw new ForbiddenError("You do not have permission to create or submit shift handovers.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to create shift handovers.");
  }

  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (hasSalesOversight(actor)) {
    return;
  }

  const assigned = await db.projectAssignment.findFirst({
    where: {
      projectId,
      employeeId: actor.employeeId,
      assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
      endedAt: null,
    },
    select: { id: true },
  });

  if (!assigned) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT",
      entityId: projectId,
      ipAddress: audit?.ipAddress,
      operation: "handover_not_assigned_sales",
    });
    throw new ForbiddenError(
      "Only an actively assigned Sales Member (or Sales Manager) may initiate a handover for this project.",
    );
  }
}

/**
 * Enforces read visibility on a Shift Handover record.
 */
export async function assertCanReadHandover(
  db: DbClientLike,
  actor: AuthorizationContext,
  handoverId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (
    !hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT) &&
    !hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE)
  ) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_read_forbidden",
      required: [PERMISSION_CODES.HANDOVERS_SUBMIT],
    });
    throw new ForbiddenError("You do not have permission to view shift handovers.");
  }

  const handover = await db.salesHandoverNote.findUnique({
    where: { id: handoverId },
    select: {
      id: true,
      projectId: true,
      outgoingEmployeeId: true,
      incomingEmployeeId: true,
    },
  });
  if (!handover) {
    throw new NotFoundError("Shift handover record not found.");
  }

  if (hasSalesOversight(actor)) {
    return;
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  if (
    handover.outgoingEmployeeId === actor.employeeId ||
    handover.incomingEmployeeId === actor.employeeId
  ) {
    return;
  }

  const assigned = await db.projectAssignment.findFirst({
    where: {
      projectId: handover.projectId,
      employeeId: actor.employeeId,
      assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
      endedAt: null,
    },
    select: { id: true },
  });

  if (!assigned) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_read_unassigned",
    });
    throw new ForbiddenError("You are not authorized to access this shift handover record.");
  }
}

/**
 * Enforces outgoing mutation authority (edit draft, submit, cancel, or revise).
 */
export async function assertCanMutateOutgoingHandover(
  db: DbClientLike,
  actor: AuthorizationContext,
  handoverId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_mutate_forbidden",
      required: [PERMISSION_CODES.HANDOVERS_SUBMIT],
    });
    throw new ForbiddenError("You do not have permission to modify shift handovers.");
  }

  const handover = await db.salesHandoverNote.findUnique({
    where: { id: handoverId },
    select: { id: true, outgoingEmployeeId: true },
  });
  if (!handover) {
    throw new NotFoundError("Shift handover record not found.");
  }

  if (hasSalesOversight(actor)) {
    return;
  }

  if (!actor.employeeId || handover.outgoingEmployeeId !== actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_mutate_not_outgoing",
    });
    throw new ForbiddenError(
      "Only the outgoing Sales Member or an authorized Sales Manager may perform this action.",
    );
  }
}

/**
 * Strictly restricts handover acknowledgement/rejection to the designated incoming Sales Member
 * and blocks self-acknowledgement.
 */
export async function assertCanRespondToHandover(
  db: DbClientLike,
  actor: AuthorizationContext,
  handoverId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_respond_forbidden",
      required: [PERMISSION_CODES.HANDOVERS_SUBMIT],
    });
    throw new ForbiddenError("You do not have permission to acknowledge or reject shift handovers.");
  }

  const handover = await db.salesHandoverNote.findUnique({
    where: { id: handoverId },
    select: { id: true, incomingEmployeeId: true, outgoingEmployeeId: true },
  });
  if (!handover) {
    throw new NotFoundError("Shift handover record not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  if (handover.outgoingEmployeeId === actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_self_acknowledgement_blocked",
    });
    throw new ForbiddenError("You cannot acknowledge or reject your own outgoing shift handover.");
  }

  if (handover.incomingEmployeeId !== actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      ipAddress: audit?.ipAddress,
      operation: "handover_respond_not_designated_incoming",
    });
    throw new ForbiddenError(
      "Only the designated incoming Sales Member may acknowledge or reject this handover.",
    );
  }
}

/**
 * Enforces authority to record/update manual Client Interactions across Projects & Queries.
 */
export async function assertCanRecordClientInteraction(
  db: DbClientLike,
  actor: AuthorizationContext,
  target: { projectId?: string | null; queryId?: string | null },
  audit?: PolicyAuditContext,
): Promise<void> {
  const hasPerm =
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER) ||
    hasPermission(actor, PERMISSION_CODES.HANDOVERS_SUBMIT) ||
    hasPermission(actor, PERMISSION_CODES.QUERIES_CREATE);

  if (!hasPerm) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: target.projectId ? "PROJECT" : "CLIENT_QUERY",
      entityId: target.projectId ?? target.queryId ?? "00000000-0000-0000-0000-000000000000",
      ipAddress: audit?.ipAddress,
      operation: "client_interaction_forbidden",
    });
    throw new ForbiddenError("You do not have permission to record client interactions.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to record client communications.");
  }

  if (hasSalesOversight(actor)) {
    return;
  }

  if (target.projectId) {
    const project = await db.project.findUnique({
      where: { id: target.projectId },
      select: { id: true },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }

    const assigned = await db.projectAssignment.findFirst({
      where: {
        projectId: target.projectId,
        employeeId: actor.employeeId,
        assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
        endedAt: null,
      },
      select: { id: true },
    });

    if (!assigned) {
      await recordAuthorizationDenied(db, {
        actorId: actor.userId,
        entityType: "PROJECT",
        entityId: target.projectId,
        ipAddress: audit?.ipAddress,
        operation: "client_interaction_project_unassigned",
      });
      throw new ForbiddenError(
        "Only an assigned project Sales Member or Sales Manager may record client interactions for this project.",
      );
    }
    return;
  }

  if (target.queryId) {
    await assertCanMutateQuery(db, actor, target.queryId, audit);
  }
}

/**
 * Checks whether the actor has cancellation governance visibility.
 */
export async function assertCanViewCancellations(
  db: DbClientLike,
  actor: AuthorizationContext,
  audit?: PolicyAuditContext,
): Promise<void> {
  const allowed = hasAnyPermission(actor, [
    PERMISSION_CODES.CANCELLATIONS_APPROVE,
    PERMISSION_CODES.REFUNDS_PROCESS,
    PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
    PERMISSION_CODES.PROJECTS_LAUNCH,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  if (allowed) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT_CANCELLATION",
    entityId: "00000000-0000-0000-0000-000000000000",
    ipAddress: audit?.ipAddress,
    operation: "cancellation_view_forbidden",
  });
  throw new ForbiddenError("You do not have permission to view project cancellations.");
}

/**
 * Enforces cancellation request creation authority (`cancellations:approve`, `system:manage`,
 * or Project Assigner / active PM / active Sales Manager on that project).
 * Developers and Sales Members are blocked.
 */
export async function assertCanRequestCancellation(
  db: DbClientLike,
  actor: AuthorizationContext,
  projectId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to request cancellation.");
  }

  if (
    hasAnyPermission(actor, [
      PERMISSION_CODES.CANCELLATIONS_APPROVE,
      PERMISSION_CODES.SYSTEM_MANAGE,
      PERMISSION_CODES.PROJECTS_LAUNCH,
    ])
  ) {
    return;
  }

  if (
    hasAnyPermission(actor, [
      PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
      PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    ])
  ) {
    const assignment = await db.projectAssignment.findFirst({
      where: {
        projectId,
        employeeId: actor.employeeId,
        assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER"] },
        endedAt: null,
      },
      select: { id: true },
    });
    if (assignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT_CANCELLATION",
    entityId: projectId,
    ipAddress: audit?.ipAddress,
    operation: "cancellation_request_forbidden",
  });
  throw new ForbiddenError(
    "Only an authorized Admin, Project Assigner, or assigned Project/Sales Manager may request project cancellation.",
  );
}

/**
 * Enforces responsibility allocation drafting/editing authority before Admin approval.
 */
export async function assertCanEditResponsibilityAllocations(
  db: DbClientLike,
  actor: AuthorizationContext,
  cancellationId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  const cancellation = await db.projectCancellation.findUnique({
    where: { id: cancellationId },
    select: { id: true, projectId: true },
  });
  if (!cancellation) {
    throw new NotFoundError("Cancellation record not found.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  if (
    hasAnyPermission(actor, [
      PERMISSION_CODES.CANCELLATIONS_APPROVE,
      PERMISSION_CODES.SYSTEM_MANAGE,
      PERMISSION_CODES.PROJECTS_LAUNCH,
    ])
  ) {
    return;
  }

  if (
    hasAnyPermission(actor, [
      PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
      PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    ])
  ) {
    const assignment = await db.projectAssignment.findFirst({
      where: {
        projectId: cancellation.projectId,
        employeeId: actor.employeeId,
        assignmentRole: { in: ["PROJECT_MANAGER", "SALES_MANAGER"] },
        endedAt: null,
      },
      select: { id: true },
    });
    if (assignment) {
      return;
    }
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "PROJECT_CANCELLATION",
    entityId: cancellationId,
    ipAddress: audit?.ipAddress,
    operation: "responsibility_allocation_edit_forbidden",
  });
  throw new ForbiddenError(
    "You are not authorized to modify responsibility allocations for this cancellation.",
  );
}

/**
 * Strictly requires `cancellations:approve` for approving/rejecting cancellations and locking responsibility shares.
 */
export async function assertCanApproveOrRejectCancellation(
  db: DbClientLike,
  actor: AuthorizationContext,
  cancellationId: string,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.CANCELLATIONS_APPROVE)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "PROJECT_CANCELLATION",
      entityId: cancellationId,
      ipAddress: audit?.ipAddress,
      operation: "cancellation_approve_reject_forbidden",
      required: [PERMISSION_CODES.CANCELLATIONS_APPROVE],
    });
    throw new ForbiddenError("Only an authorized Admin / CEO may approve or reject cancellations.");
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to approve or reject cancellations.");
  }
}

/**
 * Enforces `refunds:process` RBAC for viewing, requesting, reviewing, processing, and rejecting refunds.
 */
export async function assertCanManageRefunds(
  db: DbClientLike,
  actor: AuthorizationContext,
  entityId = "00000000-0000-0000-0000-000000000000",
  audit?: PolicyAuditContext,
): Promise<void> {
  if (!hasPermission(actor, PERMISSION_CODES.REFUNDS_PROCESS)) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "REFUND",
      entityId,
      ipAddress: audit?.ipAddress,
      operation: "refund_manage_forbidden",
      required: [PERMISSION_CODES.REFUNDS_PROCESS],
    });
    throw new ForbiddenError("You do not have permission to access or process financial refunds.");
  }
}

/**
 * Enforces strict employee KPI access:
 * - Admins / Publishers (`system:manage`, `reports:publish`, `cancellations:approve`) & PMs (`tasks:manage`)
 *   may inspect developer KPI records.
 * - Any other user (including Developers) may ONLY read their own `actor.employeeId` KPI record.
 */
export async function assertCanReadEmployeeKpi(
  db: DbClientLike,
  actor: AuthorizationContext,
  targetEmployeeId?: string,
  audit?: PolicyAuditContext,
): Promise<{ agencyWideRead: boolean }> {
  const agencyWideRead = hasAnyPermission(actor, [
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.REPORTS_PUBLISH,
    PERMISSION_CODES.CANCELLATIONS_APPROVE,
    PERMISSION_CODES.TASKS_MANAGE,
  ]);

  if (agencyWideRead) {
    return { agencyWideRead: true };
  }

  if (!actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to view KPI records.");
  }

  if (targetEmployeeId && targetEmployeeId !== actor.employeeId) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "EMPLOYEE_KPI",
      entityId: targetEmployeeId,
      ipAddress: audit?.ipAddress,
      operation: "kpi_cross_employee_access_blocked",
    });
    throw new ForbiddenError("You can only access your own KPI performance record.");
  }

  return { agencyWideRead: false };
}

/**
 * Enforces calculation, publishing, and KPI formula management authority (`system:manage` or `reports:publish`).
 */
export async function assertCanManageKpis(
  db: DbClientLike,
  actor: AuthorizationContext,
  entityId = "00000000-0000-0000-0000-000000000000",
  audit?: PolicyAuditContext,
): Promise<void> {
  const allowed = hasAnyPermission(actor, [
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.REPORTS_PUBLISH,
  ]);
  if (!allowed) {
    await recordAuthorizationDenied(db, {
      actorId: actor.userId,
      entityType: "EMPLOYEE_KPI",
      entityId,
      ipAddress: audit?.ipAddress,
      operation: "kpi_manage_forbidden",
      required: [PERMISSION_CODES.REPORTS_PUBLISH],
    });
    throw new ForbiddenError(
      "Only authorized Admin / CEO or KPI administrators may calculate, publish, or modify KPI formulas.",
    );
  }
}

export type StageFReportScope =
  | "MONTHLY_EXECUTIVE"
  | "SALES_CRM"
  | "PROJECT_DELIVERY"
  | "EMPLOYEE_PERFORMANCE"
  | "CANCELLATION_REFUND"
  | "REFUND_LEDGER";

export interface ReportVisibilityCapabilities {
  canPublishReports: boolean;
  canViewSalesAnalytics: boolean;
  canViewProjectAnalytics: boolean;
  canViewDeveloperKpis: boolean;
  canViewSalesWorkload: boolean;
  canViewCancellationStats: boolean;
  canViewFinancialRefunds: boolean;
}

export function getReportVisibilityCapabilities(
  actor: AuthorizationContext,
): ReportVisibilityCapabilities {
  const canPublishReports = hasAnyPermission(actor, [
    PERMISSION_CODES.REPORTS_PUBLISH,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  return {
    canPublishReports,
    canViewSalesAnalytics:
      canPublishReports || hasPermission(actor, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF),
    canViewProjectAnalytics:
      canPublishReports ||
      hasAnyPermission(actor, [
        PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
        PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
      ]),
    canViewDeveloperKpis:
      canPublishReports || hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE),
    canViewSalesWorkload:
      canPublishReports || hasPermission(actor, PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF),
    canViewCancellationStats:
      canPublishReports ||
      hasAnyPermission(actor, [
        PERMISSION_CODES.CANCELLATIONS_APPROVE,
        PERMISSION_CODES.REFUNDS_PROCESS,
        PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
        PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
      ]),
    canViewFinancialRefunds:
      canPublishReports || hasPermission(actor, PERMISSION_CODES.REFUNDS_PROCESS),
  };
}

/**
 * Enforces domain-level read permissions for Stage F analytics & reporting endpoints.
 * Prevents Developers, unauthorized Sales Members, and cross-domain roles from inspecting restricted data.
 */
export async function assertCanReadReportScope(
  db: DbClientLike,
  actor: AuthorizationContext,
  scope: StageFReportScope,
  audit?: PolicyAuditContext,
): Promise<ReportVisibilityCapabilities> {
  const caps = getReportVisibilityCapabilities(actor);

  let allowed = false;
  switch (scope) {
    case "MONTHLY_EXECUTIVE":
      allowed =
        caps.canPublishReports ||
        hasAnyPermission(actor, [
          PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
          PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
        ]);
      break;
    case "SALES_CRM":
      allowed = caps.canViewSalesAnalytics;
      break;
    case "PROJECT_DELIVERY":
      allowed = caps.canViewProjectAnalytics;
      break;
    case "EMPLOYEE_PERFORMANCE":
      allowed = caps.canViewDeveloperKpis || caps.canViewSalesWorkload;
      break;
    case "CANCELLATION_REFUND":
      allowed = caps.canViewCancellationStats;
      break;
    case "REFUND_LEDGER":
      allowed = caps.canViewFinancialRefunds;
      break;
  }

  if (allowed) {
    return caps;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "MONTHLY_REPORT",
    entityId: "00000000-0000-0000-0000-000000000000",
    ipAddress: audit?.ipAddress,
    operation: `report_read_${scope.toLowerCase()}_forbidden`,
    required: [PERMISSION_CODES.REPORTS_PUBLISH],
  });
  throw new ForbiddenError(`You do not have permission to access ${scope} reports.`);
}

/**
 * Enforces draft creation, recalculation, correction versioning, and publishing authority (`reports:publish`).
 */
export async function assertCanManageReports(
  db: DbClientLike,
  actor: AuthorizationContext,
  entityId = "00000000-0000-0000-0000-000000000000",
  audit?: PolicyAuditContext,
): Promise<void> {
  if (
    hasAnyPermission(actor, [
      PERMISSION_CODES.REPORTS_PUBLISH,
      PERMISSION_CODES.SYSTEM_MANAGE,
    ])
  ) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "MONTHLY_REPORT",
    entityId,
    ipAddress: audit?.ipAddress,
    operation: "report_manage_forbidden",
    required: [PERMISSION_CODES.REPORTS_PUBLISH],
  });
  throw new ForbiddenError(
    "Only authorized Admin / CEO report publishers may generate, version, or publish official reports.",
  );
}

export const TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS = [
  PERMISSION_CODES.SYSTEM_MANAGE,
  PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
] as const;

/**
 * Enforces agency member directory listing access (`system:manage`, `projects:assign_managers`,
 * `projects:assign_developers`, or `projects:assign_sales_member`).
 * Developers and Sales Members cannot browse the full employee directory.
 */
export async function assertCanReadMemberDirectory(
  db: DbClientLike,
  actor: AuthorizationContext,
  audit?: PolicyAuditContext,
): Promise<void> {
  if (hasAnyPermission(actor, TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS)) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "EMPLOYEE",
    entityId: "00000000-0000-0000-0000-000000000000",
    ipAddress: audit?.ipAddress,
    operation: "member_directory_read_forbidden",
    required: [...TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS],
  });
  throw new ForbiddenError(
    "You do not have permission to view the agency member directory.",
  );
}

/**
 * Enforces member profile detail access:
 * - Directory-authorized managers/admins may inspect active employee profiles.
 * - Any active employee (including Developers and Sales Members) may read strictly their OWN profile.
 */
export async function assertCanReadMemberProfile(
  db: DbClientLike,
  actor: AuthorizationContext,
  targetEmployeeId: string,
  audit?: PolicyAuditContext,
): Promise<{ isSelf: boolean; hasDirectoryAccess: boolean }> {
  const hasDirectoryAccess = hasAnyPermission(actor, TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS);
  const isSelf = Boolean(actor.employeeId && actor.employeeId === targetEmployeeId);

  if (hasDirectoryAccess || isSelf) {
    return { isSelf, hasDirectoryAccess };
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "EMPLOYEE",
    entityId: targetEmployeeId,
    ipAddress: audit?.ipAddress,
    operation: "member_profile_idor_blocked",
    required: [...TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS],
  });
  throw new ForbiddenError("You can only view your own member profile.");
}

/**
 * Enforces read-only access to organizational teams and department summaries.
 */
export async function assertCanReadTeamsDirectory(
  db: DbClientLike,
  actor: AuthorizationContext,
  entityId = "00000000-0000-0000-0000-000000000000",
  audit?: PolicyAuditContext,
): Promise<void> {
  if (hasAnyPermission(actor, TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS)) {
    return;
  }

  await recordAuthorizationDenied(db, {
    actorId: actor.userId,
    entityType: "TEAM",
    entityId,
    ipAddress: audit?.ipAddress,
    operation: "team_directory_read_forbidden",
    required: [...TEAM_AND_MEMBER_DIRECTORY_PERMISSIONS],
  });
  throw new ForbiddenError("You do not have permission to view organizational teams.");
}
