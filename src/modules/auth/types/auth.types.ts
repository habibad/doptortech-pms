import type { RoleCode } from "@/generated/prisma/enums";
import type { PermissionCode } from "../constants/rbac.constants";

export interface AuthSessionUser {
  sessionId: string;
  userId: string;
  employeeId: string | null;
  name: string;
  email: string;
  designation: string | null;
  departmentName: string | null;
  roles: RoleCode[];
  permissions: PermissionCode[];
  lastLoginAt: string | null;
  sessionExpiresAt: string;
}
