import type { RoleCode } from "@/generated/prisma/enums";

export interface AuthSessionUser {
  sessionId: string;
  userId: string;
  employeeId: string | null;
  name: string;
  email: string;
  designation: string | null;
  departmentName: string | null;
  roles: RoleCode[];
  lastLoginAt: string | null;
  sessionExpiresAt: string;
}
