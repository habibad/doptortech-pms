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
