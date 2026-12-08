import Link from "next/link";
import { ArrowLeftIcon, CalendarIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { ProjectTabs } from "@/components/projects/project-tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { getClientById, getProjectById } from "@/data";
import { formatDate } from "@/lib/utils";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getProjectById(id);

  if (!project) {
    return (
      <PageContainer>
        <EmptyState
          title="Project not found"
          description="The requested project does not exist in the demo workspace."
          action={
            <Button variant="outline" render={<Link href="/projects" />}>
              Back to All Projects
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const client = getClientById(project.clientId);

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to All Projects
        </Link>
      </div>

      <PageHeader
        title={`${project.projectCode} — ${project.title}`}
        description={`${client?.companyName ?? ""} · Launch ${formatDate(project.launchDate)} · Deadline ${formatDate(project.deadline)}`}
        badge={
          <div className="flex items-center gap-1.5">
            <PriorityBadge priority={project.priority} />
            <StatusBadge status={project.status} />
          </div>
        }
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/tasks" />}>
              <CalendarIcon className="mr-1.5 size-3.5" />
              Tasks
            </Button>
            <Button size="sm" render={<Link href="/handovers" />}>
              Shift Handovers
            </Button>
          </>
        }
      />

      <ProjectTabs project={project} />
    </PageContainer>
  );
}
