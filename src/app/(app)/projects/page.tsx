import { RequirePermissionGuard } from "@/components/auth/require-permission-guard";
import { ProjectsListView } from "@/components/projects/projects-list-view";
import { PERMISSION_CODES } from "@/modules/auth";

export default function ProjectsPage() {
  return (
    <RequirePermissionGuard
      permission={PERMISSION_CODES.PROJECTS_READ_ALL}
      description="All-agency project portfolio access requires portfolio visibility permission. Use My Assigned Projects for your active assignments."
    >
      <ProjectsListView />
    </RequirePermissionGuard>
  );
}
