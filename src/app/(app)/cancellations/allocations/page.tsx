import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";
import { ResponsibilityAllocationsView } from "@/modules/cancellations/components/responsibility-allocations-view";

const ALLOCATION_PERMISSIONS = [
  PERMISSION_CODES.SYSTEM_MANAGE,
  PERMISSION_CODES.CANCELLATIONS_APPROVE,
  PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
  PERMISSION_CODES.PROJECTS_LAUNCH,
] as const;

export default function ResponsibilityAllocationsOverviewPage() {
  return (
    <RequirePermissionGuard anyOf={ALLOCATION_PERMISSIONS}>
      <ResponsibilityAllocationsView />
    </RequirePermissionGuard>
  );
}
