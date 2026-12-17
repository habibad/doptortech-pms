import "server-only";
import { NotFoundError } from "@/lib/errors";
import { parseOrThrow, uuidSchema } from "@/lib/validations";
import {
  findSafeMemberDirectory,
  findSafeMemberProfileById,
  listActiveDepartments,
  type DbClientLike,
  type SafeMemberDirectoryRecord,
} from "@/server/repositories";
import {
  assertCanReadMemberDirectory,
  assertCanReadMemberProfile,
  hasPermission,
  PERMISSION_CODES,
} from "@/server/security";
import type { ServiceContext } from "@/server/services/base-service";
import type {
  DepartmentOptionDto,
  MemberDirectoryItemDto,
  MemberProfileDetailDto,
} from "../types/user-management.types";

function toMemberDirectoryDto(row: SafeMemberDirectoryRecord): MemberDirectoryItemDto {
  const uniqueProjects = new Set(row.projectAssignments.map((p) => p.projectId));
  const uniqueTasks = new Set(row.taskAssignments.map((t) => t.taskId));

  return {
    employeeId: row.id,
    name: row.user.name,
    email: row.user.email,
    designation: row.designation,
    employmentType: row.employmentType,
    bio: row.bio,
    joinedAt: row.joinedAt.toISOString(),
    isActive: row.isActive && row.user.isActive,
    department: {
      id: row.department.id,
      name: row.department.name,
    },
    roles: row.user.userRoles.map((ur) => ({
      code: ur.role.code,
      name: ur.role.name,
    })),
    activeProjectCount: uniqueProjects.size,
    activeTaskCount: uniqueTasks.size,
  };
}

/**
 * Lists safe PostgreSQL employee directory profiles for authorized managers and admins.
 */
export async function listMemberDirectory(
  db: DbClientLike,
  ctx: ServiceContext,
  filters: { search?: string; departmentId?: string } = {},
): Promise<{ items: MemberDirectoryItemDto[]; departments: DepartmentOptionDto[] }> {
  await assertCanReadMemberDirectory(db, ctx.actor, { ipAddress: ctx.ipAddress });

  const departmentId = filters.departmentId
    ? parseOrThrow(uuidSchema, filters.departmentId)
    : undefined;
  const includeInactive = hasPermission(ctx.actor, PERMISSION_CODES.SYSTEM_MANAGE);

  const [rows, departments] = await Promise.all([
    findSafeMemberDirectory(db, {
      search: filters.search,
      departmentId,
      includeInactive,
    }),
    listActiveDepartments(db),
  ]);

  return {
    items: rows.map(toMemberDirectoryDto),
    departments,
  };
}

/**
 * Loads a single PostgreSQL employee profile by UUID.
 * Permits directory-authorized managers/admins OR the authenticated employee viewing their own profile.
 */
export async function getMemberProfile(
  db: DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
): Promise<MemberProfileDetailDto> {
  const employeeId = parseOrThrow(uuidSchema, rawEmployeeId);
  const { isSelf, hasDirectoryAccess } = await assertCanReadMemberProfile(
    db,
    ctx.actor,
    employeeId,
    { ipAddress: ctx.ipAddress },
  );

  const record = await findSafeMemberProfileById(db, employeeId);
  const isSystemAdmin = hasPermission(ctx.actor, PERMISSION_CODES.SYSTEM_MANAGE);

  if (!record || (!isSystemAdmin && (!record.isActive || !record.user.isActive))) {
    throw new NotFoundError("Member profile not found.");
  }

  const canViewAllProjects =
    hasPermission(ctx.actor, PERMISSION_CODES.PROJECTS_READ_ALL) || isSelf || hasDirectoryAccess;

  const uniqueActiveProjectIds = new Set(
    record.projectAssignments.filter((pa) => pa.endedAt === null).map((pa) => pa.project.id),
  );
  const uniqueTaskIds = new Set(record.taskAssignments.map((ta) => ta.task.id));

  return {
    employeeId: record.id,
    name: record.user.name,
    email: record.user.email,
    designation: record.designation,
    employmentType: record.employmentType,
    bio: record.bio,
    joinedAt: record.joinedAt.toISOString(),
    isActive: record.isActive && record.user.isActive,
    department: {
      id: record.department.id,
      name: record.department.name,
    },
    roles: record.user.userRoles.map((ur) => ({
      code: ur.role.code,
      name: ur.role.name,
    })),
    activeProjectCount: uniqueActiveProjectIds.size,
    activeTaskCount: uniqueTaskIds.size,
    assignments: canViewAllProjects
      ? record.projectAssignments.map((pa) => ({
          id: pa.id,
          projectId: pa.project.id,
          projectCode: pa.project.projectCode,
          projectTitle: pa.project.title,
          projectStatus: pa.project.status,
          assignmentRole: pa.assignmentRole,
          assignedAt: pa.assignedAt.toISOString(),
          endedAt: pa.endedAt ? pa.endedAt.toISOString() : null,
        }))
      : [],
    activeTasks: record.taskAssignments.map((ta) => ({
      id: ta.task.id,
      taskCode: ta.task.taskCode,
      title: ta.task.title,
      statusCode: ta.task.status.code,
      statusName: ta.task.status.name,
      deadline: ta.task.deadline.toISOString(),
      projectId: ta.task.project.id,
      projectCode: ta.task.project.projectCode,
      projectTitle: ta.task.project.title,
    })),
  };
}
