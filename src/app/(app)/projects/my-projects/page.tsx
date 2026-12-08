"use client";

import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { ProjectCard } from "@/components/projects/project-card";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PROJECTS } from "@/data";

export default function MyAssignedProjectsPage() {
  const { role, currentMember, capabilities } = useRolePreview();

  const myProjects = PROJECTS.filter((p) => {
    if (role === "ADMIN_CEO" || role === "SALES_MEMBER") return true;
    return (
      p.projectAssignerId === currentMember.id ||
      p.projectManagerId === currentMember.id ||
      p.salesManagerId === currentMember.id ||
      p.salesMemberId === currentMember.id ||
      p.primaryDeveloperId === currentMember.id ||
      p.secondaryDeveloperId === currentMember.id ||
      p.additionalDeveloperIds.includes(currentMember.id)
    );
  });

  return (
    <PageContainer>
      <PageHeader
        title="My Assigned Projects"
        description={`Projects scoped for ${currentMember.name} under the "${capabilities.label}" preview role.`}
        badge={<Badge variant="secondary">{myProjects.length} visible</Badge>}
        actions={
          <Button variant="outline" size="sm" render={<Link href="/projects" />}>
            All Agency Projects
          </Button>
        }
      />

      {myProjects.length === 0 ? (
        <EmptyState title="No assigned projects for this member" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {myProjects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
