import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { PERMISSION_CODES } from "@/modules/auth";
import { ProjectsDirectoryView } from "@/modules/projects/components/projects-directory-view";

export default function ProjectsListPage() {
  return (
    <RequirePermissionGuard permission={PERMISSION_CODES.PROJECTS_READ_ALL}>
      <ProjectsDirectoryView scope="all" />
    </RequirePermissionGuard>
  );
}
