import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { MilestoneDetailView } from "@/modules/milestones/components/milestone-detail-view";

async function MilestoneDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MilestoneDetailView milestoneId={id} />;
}

export default function MilestoneDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={5} />
        </PageContainer>
      }
    >
      <MilestoneDetailInner params={params} />
    </Suspense>
  );
}
