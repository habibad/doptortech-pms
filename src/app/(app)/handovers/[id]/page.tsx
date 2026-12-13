import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { HandoverDetailView } from "@/modules/handovers/components/handover-detail-view";

async function HandoverDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HandoverDetailView handoverId={id} />;
}

export default function HandoverDetailPage({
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
      <HandoverDetailInner params={params} />
    </Suspense>
  );
}
