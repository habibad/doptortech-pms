import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { ProjectDetailView } from "@/modules/projects/components/project-detail-view";

async function ProjectDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetailView projectId={id} />;
}

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <ProjectDetailInner params={params} />
    </Suspense>
  );
}
