import "server-only";
import type { ProjectAssignmentRole } from "@/generated/prisma/client";
import type { DbClientLike } from "@/server/repositories";
import type { PermissionCode } from "@/server/security";

export interface ResolvedNotificationRecipient {
  userId: string;
  name: string;
  email: string;
}

/**
 * Resolves and deduplicates eligible active notification recipients from candidate user IDs.
 * Strictly excludes inactive users, inactive employees, and (by default) the triggering actor.
 */
export async function resolveEligibleRecipients(
  db: DbClientLike,
  params: {
    candidateUserIds: string[];
    actorUserId?: string | null;
    excludeActor?: boolean;
  },
): Promise<ResolvedNotificationRecipient[]> {
  const excludeActor = params.excludeActor ?? true;
  const uniqueIds = Array.from(
    new Set(
      params.candidateUserIds.filter((id) => {
        if (!id) return false;
        if (excludeActor && params.actorUserId && id === params.actorUserId) {
          return false;
        }
        return true;
      }),
    ),
  );

  if (uniqueIds.length === 0) {
    return [];
  }

  const users = await db.user.findMany({
    where: {
      id: { in: uniqueIds },
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      employee: {
        select: { id: true, isActive: true },
      },
    },
  });

  const eligible: ResolvedNotificationRecipient[] = [];
  for (const user of users) {
    if (user.employee && !user.employee.isActive) {
      continue;
    }
    eligible.push({
      userId: user.id,
      name: user.name,
      email: user.email,
    });
  }

  return eligible;
}

/**
 * Resolves active assigned user IDs for a project, optionally filtered by assignment roles.
 */
export async function getProjectAssignedUserIds(
  db: DbClientLike,
  projectId: string,
  roles?: ProjectAssignmentRole[],
): Promise<string[]> {
  const rows = await db.projectAssignment.findMany({
    where: {
      projectId,
      endedAt: null,
      ...(roles && roles.length > 0 ? { assignmentRole: { in: roles } } : {}),
      employee: {
        isActive: true,
        user: { isActive: true },
      },
    },
    select: {
      employee: {
        select: { userId: true },
      },
    },
  });

  return Array.from(new Set(rows.map((r) => r.employee.userId)));
}

/**
 * Resolves active developer user IDs currently assigned to a task.
 */
export async function getTaskAssignedUserIds(
  db: DbClientLike,
  taskId: string,
): Promise<string[]> {
  const rows = await db.taskAssignment.findMany({
    where: {
      taskId,
      endedAt: null,
      employee: {
        isActive: true,
        user: { isActive: true },
      },
    },
    select: {
      employee: {
        select: { userId: true },
      },
    },
  });

  return Array.from(new Set(rows.map((r) => r.employee.userId)));
}

/**
 * Resolves ALL active developer user IDs included on a project — combining active
 * project-level developer roles (`PRIMARY_DEVELOPER`, `SECONDARY_DEVELOPER`, `ADDITIONAL_DEVELOPER`)
 * and any developer currently assigned to tasks on that project.
 */
export async function getProjectIncludedDeveloperUserIds(
  db: DbClientLike,
  projectId: string,
): Promise<string[]> {
  const [projectRows, taskRows] = await Promise.all([
    db.projectAssignment.findMany({
      where: {
        projectId,
        endedAt: null,
        assignmentRole: {
          in: ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"],
        },
        employee: {
          isActive: true,
          user: { isActive: true },
        },
      },
      select: {
        employee: {
          select: { userId: true },
        },
      },
    }),
    db.taskAssignment.findMany({
      where: {
        task: { projectId },
        employee: {
          isActive: true,
          user: { isActive: true },
        },
      },
      select: {
        employee: {
          select: { userId: true },
        },
      },
    }),
  ]);

  return Array.from(
    new Set([
      ...projectRows.map((r) => r.employee.userId),
      ...taskRows.map((r) => r.employee.userId),
    ]),
  );
}

/**
 * Resolves the active Sales Member assigned to a ClientQuery (if any).
 */
export async function getQueryAssignedUserIds(
  db: DbClientLike,
  queryId: string,
): Promise<string[]> {
  const rows = await db.queryAssignment.findMany({
    where: {
      queryId,
      assignmentStatus: "ACTIVE",
      endedAt: null,
      employee: {
        isActive: true,
        user: { isActive: true },
      },
    },
    select: {
      employee: {
        select: { userId: true },
      },
    },
  });

  return Array.from(new Set(rows.map((r) => r.employee.userId)));
}

/**
 * Resolves active users whose canonical database role holds a specific permission code.
 */
export async function getActiveUserIdsWithPermission(
  db: DbClientLike,
  permissionCode: PermissionCode,
): Promise<string[]> {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      OR: [{ employee: null }, { employee: { isActive: true } }],
      userRoles: {
        some: {
          role: {
            rolePermissions: {
              some: {
                permission: {
                  code: permissionCode,
                },
              },
            },
          },
        },
      },
    },
    select: { id: true },
  });

  return Array.from(new Set(users.map((u) => u.id)));
}
