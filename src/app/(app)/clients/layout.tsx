import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function ClientsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard
      anyOf={[PERMISSION_CODES.PROJECTS_READ_ALL, PERMISSION_CODES.QUERIES_READ]}
    >
      {children}
    </RequirePermissionGuard>
  );
}
