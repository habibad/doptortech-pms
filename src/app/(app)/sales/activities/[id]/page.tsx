import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { SalesActivityDetailView } from "@/modules/sales/components/sales-activity-detail-view";

async function ActivityDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SalesActivityDetailView activityId={id} />;
}

export default function SalesActivityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={4} />
        </PageContainer>
      }
    >
      <ActivityDetailInner params={params} />
    </Suspense>
  );
}
