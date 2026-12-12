import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function ReportsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard
      anyOf={[
        PERMISSION_CODES.REPORTS_PUBLISH,
        PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
        PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
        PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
      ]}
    >
      {children}
    </RequirePermissionGuard>
  );
}
