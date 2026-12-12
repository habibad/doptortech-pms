import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { DealDetailView } from "@/modules/sales/components/deal-detail-view";

async function DealDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealDetailView dealId={id} />;
}

export default function DealDetailPage({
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
      <DealDetailInner params={params} />
    </Suspense>
  );
}
