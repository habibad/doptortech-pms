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
  EmployeeDirectoryItemDto,
  EmployeeManagementMetadataDto,
  EmployeeRoleAssignmentDto,
  OnboardingCredentialMode,
  OnboardEmployeeResultDto,
  UpdateEmployeeRolesResultDto,
  UpdateEmployeeStatusResultDto,
} from "./types/user-management.types";

export const USERS_MODULE = {
  id: "users",
  name: "Users & Employees",
  status: "stage_c",
} as const;
