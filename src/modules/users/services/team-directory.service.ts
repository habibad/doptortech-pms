import "server-only";
import { NotFoundError } from "@/lib/errors";
import { parseOrThrow, uuidSchema } from "@/lib/validations";
import {
  findDepartmentsWithActiveCounts,
  findTeamDetailById,
  findTeamsWithMembers,
  type DbClientLike,
} from "@/server/repositories";
import { assertCanReadTeamsDirectory } from "@/server/security";
import type { ServiceContext } from "@/server/services/base-service";
import type {
  TeamMemberSummaryDto,
  TeamsDirectoryDto,
  TeamSummaryDto,
} from "../types/user-management.types";

type RawTeamRecord = Awaited<ReturnType<typeof findTeamsWithMembers>>[number];

function mapTeamRecord(team: RawTeamRecord): TeamSummaryDto {
  const members: TeamMemberSummaryDto[] = team.members.map((tm) => {
    const emp = tm.employee;
    const activeProjects = new Set(emp.projectAssignments.map((p) => p.projectId));
    const activeTasks = new Set(emp.taskAssignments.map((t) => t.taskId));
    return {
      employeeId: emp.id,
      name: emp.user.name,
      email: emp.user.email,
      designation: emp.designation,
      departmentName: emp.department.name,
      joinedAt: tm.joinedAt.toISOString(),
      roles: emp.user.userRoles.map((ur) => ({
        code: ur.role.code,
        name: ur.role.name,
      })),
      activeProjectCount: activeProjects.size,
      activeTaskCount: activeTasks.size,
    };
  });

  const activeTaskIds = new Set<string>();
  for (const tm of team.members) {
    for (const ta of tm.employee.taskAssignments) {
      activeTaskIds.add(ta.taskId);
    }
  }

  return {
    id: team.id,
    name: team.name,
    departmentId: team.departmentId,
    departmentName: team.department.name,
    serviceFocus: team.serviceFocus,
    description: team.description,
    isActive: team.isActive,
    memberCount: members.length,
    activeTaskCount: activeTaskIds.size,
    members,
  };
}

/**
 * Lists active PostgreSQL organizational teams and department groupings (read-only).
 */
export async function listTeamsDirectory(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<TeamsDirectoryDto> {
  await assertCanReadTeamsDirectory(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });

  const [teams, departments] = await Promise.all([
    findTeamsWithMembers(db),
    findDepartmentsWithActiveCounts(db),
  ]);

  return {
    teams: teams.map(mapTeamRecord),
    departments: departments.map((d) => ({
      id: d.id,
      name: d.name,
      activeMemberCount: d._count.employees,
    })),
  };
}

/**
 * Loads a single PostgreSQL team and its active members by UUID (read-only).
 */
export async function getTeamDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawTeamId: string,
): Promise<TeamSummaryDto> {
  const teamId = parseOrThrow(uuidSchema, rawTeamId);
  await assertCanReadTeamsDirectory(db, ctx.actor, teamId, { ipAddress: ctx.ipAddress });

  const team = await findTeamDetailById(db, teamId);
  if (!team || !team.isActive) {
    throw new NotFoundError("Team record not found.");
  }

  return mapTeamRecord(team);
}
