import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function AuditLogsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard permission={PERMISSION_CODES.AUDIT_READ}>
      {children}
    </RequirePermissionGuard>
  );
}
