import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { QueryDetailView } from "@/modules/clients/components/query-detail-view";

async function QueryDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QueryDetailView queryId={id} />;
}

export default function QueryDetailPage({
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
      <QueryDetailInner params={params} />
    </Suspense>
  );
}
