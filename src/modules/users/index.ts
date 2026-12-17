export {
  canonicalRoleCodeSchema,
  EMPLOYMENT_TYPES,
  employeeListQuerySchema,
  employmentTypeSchema,
  onboardingCredentialModeSchema,
  onboardEmployeeSchema,
  roleCodeListSchema,
  updateEmployeeProfileSchema,
  updateEmployeeRolesSchema,
  updateEmployeeStatusSchema,
  type EmployeeListQueryInput,
  type OnboardEmployeeInput,
  type UpdateEmployeeProfileInput,
  type UpdateEmployeeRolesInput,
  type UpdateEmployeeStatusInput,
} from "./validators/user-management.validators";

export type {
  CanonicalRoleOptionDto,
  DepartmentOptionDto,
  DepartmentSummaryDto,
  EmployeeDirectoryItemDto,
  EmployeeManagementMetadataDto,
  EmployeeRoleAssignmentDto,
  MemberDirectoryItemDto,
  MemberProfileAssignmentDto,
  MemberProfileDetailDto,
  MemberProfileTaskDto,
  OnboardingCredentialMode,
  OnboardEmployeeResultDto,
  SystemAdministrationOverviewDto,
  TeamMemberSummaryDto,
  TeamSummaryDto,
  TeamsDirectoryDto,
  UpdateEmployeeRolesResultDto,
  UpdateEmployeeStatusResultDto,
} from "./types/user-management.types";

export const USERS_MODULE = {
  id: "users",
  name: "Users & Employees",
  status: "stage_c",
} as const;
