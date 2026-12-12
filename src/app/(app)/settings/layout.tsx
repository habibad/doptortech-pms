import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard permission={PERMISSION_CODES.SYSTEM_MANAGE}>
      {children}
    </RequirePermissionGuard>
  );
}
