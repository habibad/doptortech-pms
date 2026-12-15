import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { DeliverableDetailView } from "@/modules/deliverables/components/deliverable-detail-view";

async function DeliverableDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DeliverableDetailView deliverableId={id} />;
}

export default function DeliverableDetailPage({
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
      <DeliverableDetailInner params={params} />
    </Suspense>
  );
}
