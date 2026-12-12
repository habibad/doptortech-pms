import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function CancellationsLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard
      anyOf={[
        PERMISSION_CODES.CANCELLATIONS_APPROVE,
        PERMISSION_CODES.REFUNDS_PROCESS,
        PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
        PERMISSION_CODES.PROJECTS_LAUNCH,
        PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
      ]}
    >
      {children}
    </RequirePermissionGuard>
  );
}
