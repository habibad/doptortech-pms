import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function ProjectLaunchesLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard permission={PERMISSION_CODES.PROJECTS_LAUNCH}>
      {children}
    </RequirePermissionGuard>
  );
}
