import type { EmploymentType, RoleCode } from "@/generated/prisma/enums";
import type { PermissionCode } from "@/modules/auth";

export type OnboardingCredentialMode = "INITIAL_PASSWORD" | "RESET_TOKEN_INVITE";

export interface EmployeeRoleAssignmentDto {
  id: string;
  code: RoleCode;
  name: string;
  assignedAt: string;
}

export interface EmployeeDirectoryItemDto {
  employeeId: string;
  userId: string;
  name: string;
  email: string;
  designation: string;
  employmentType: EmploymentType;
  bio: string | null;
  joinedAt: string;
  isActive: boolean;
  userIsActive: boolean;
  employeeIsActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  activeSessionsCount: number;
  department: {
    id: string;
    name: string;
  };
  roles: EmployeeRoleAssignmentDto[];
}

export interface DepartmentOptionDto {
  id: string;
  name: string;
}

export interface CanonicalRoleOptionDto {
  id: string;
  code: RoleCode;
  name: string;
  description: string | null;
  permissions: Array<{
    id: string;
    code: PermissionCode | string;
    module: string;
    action: string;
  }>;
}

export interface EmployeeManagementMetadataDto {
  roles: CanonicalRoleOptionDto[];
  departments: DepartmentOptionDto[];
  employmentTypes: readonly EmploymentType[];
}

export interface OnboardEmployeeResultDto {
  employee: EmployeeDirectoryItemDto;
  credentialMode: OnboardingCredentialMode;
  resetInviteExpiresAt?: string;
  devInviteResetToken?: string;
}

export interface UpdateEmployeeRolesResultDto {
  employee: EmployeeDirectoryItemDto;
  previousRoles: RoleCode[];
  newRoles: RoleCode[];
}

export interface UpdateEmployeeStatusResultDto {
  employee: EmployeeDirectoryItemDto;
  previousIsActive: boolean;
  newIsActive: boolean;
  revokedSessionsCount: number;
}

export interface MemberDirectoryItemDto {
  employeeId: string;
  name: string;
  email: string;
  designation: string;
  employmentType: EmploymentType;
  bio: string | null;
  joinedAt: string;
  isActive: boolean;
  department: {
    id: string;
    name: string;
  };
  roles: Array<{
    code: RoleCode;
    name: string;
  }>;
  activeProjectCount: number;
  activeTaskCount: number;
}

export interface MemberProfileAssignmentDto {
  id: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  projectStatus: string;
  assignmentRole: string;
  assignedAt: string;
  endedAt: string | null;
}

export interface MemberProfileTaskDto {
  id: string;
  taskCode: string;
  title: string;
  statusCode: string;
  statusName: string;
  deadline: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
}

export interface MemberProfileDetailDto extends MemberDirectoryItemDto {
  assignments: MemberProfileAssignmentDto[];
  activeTasks: MemberProfileTaskDto[];
}

export interface DepartmentSummaryDto {
  id: string;
  name: string;
  activeMemberCount: number;
}

export interface TeamMemberSummaryDto {
  employeeId: string;
  name: string;
  email: string;
  designation: string;
  departmentName: string;
  joinedAt: string;
  roles: Array<{ code: RoleCode; name: string }>;
  activeProjectCount: number;
  activeTaskCount: number;
}

export interface TeamSummaryDto {
  id: string;
  name: string;
  departmentId: string;
  departmentName: string;
  serviceFocus: string;
  description: string | null;
  isActive: boolean;
  memberCount: number;
  activeTaskCount: number;
  members: TeamMemberSummaryDto[];
}

export interface TeamsDirectoryDto {
  teams: TeamSummaryDto[];
  departments: DepartmentSummaryDto[];
}

export interface SystemAdministrationOverviewDto {
  roles: Array<CanonicalRoleOptionDto & { assignedUserCount: number }>;
  permissions: Array<{
    id: string;
    code: string;
    module: string;
    action: string;
  }>;
  summary: {
    activeEmployeeCount: number;
    departmentCount: number;
    teamCount: number;
    reportingTimezone: string;
    defaultCurrency: string;
    smtpConfigured: boolean;
  };
}
