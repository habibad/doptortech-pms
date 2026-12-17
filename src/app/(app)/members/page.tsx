import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";
import { MembersDirectoryView } from "@/modules/users/components/members-directory-view";

const MEMBER_DIRECTORY_PERMISSIONS = [
  PERMISSION_CODES.SYSTEM_MANAGE,
  PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
  PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
] as const;

export default function MembersPage() {
  return (
    <RequirePermissionGuard anyOf={MEMBER_DIRECTORY_PERMISSIONS}>
      <MembersDirectoryView />
    </RequirePermissionGuard>
  );
}
