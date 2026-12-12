import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

const ASSIGNMENT_OVERVIEW_PERMISSIONS = [
  PERMISSION_CODES.SYSTEM_MANAGE,
  PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
] as const;

export default function AssignmentsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard anyOf={ASSIGNMENT_OVERVIEW_PERMISSIONS}>
      {children}
    </RequirePermissionGuard>
  );
}
