import "server-only";
import type { RoleCode } from "@/generated/prisma/client";
import {
  CANONICAL_ROLES,
  isCanonicalPermissionCode,
  isCanonicalRole,
  PERMISSION_CODES,
  type PermissionCode,
} from "@/modules/auth/constants/rbac.constants";

export {
  CANONICAL_ROLES,
  isCanonicalPermissionCode,
  isCanonicalRole,
  PERMISSION_CODES,
  type PermissionCode,
};

export interface AuthorizationContext {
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
