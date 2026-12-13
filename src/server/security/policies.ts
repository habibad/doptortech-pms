import "server-only";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { DbClientLike } from "@/server/auth/audit";
import {
  hasAllPermissions,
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
