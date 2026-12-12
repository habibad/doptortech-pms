import type { ReactNode } from "react";
import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";

export default function SalesLayout({ children }: { children: ReactNode }) {
  return (
    <RequirePermissionGuard anyOf={[PERMISSION_CODES.QUERIES_READ, PERMISSION_CODES.QUERIES_CREATE]}>
      {children}
    </RequirePermissionGuard>
  );
}
