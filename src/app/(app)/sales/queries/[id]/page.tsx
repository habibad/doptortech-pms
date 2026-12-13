import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { QueryDetailView } from "@/modules/clients/components/query-detail-view";

async function QueryDetailInner({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);
  return <QueryDetailView queryId={id} initialTab={resolvedSearch.tab} />;
}

export default function QueryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <QueryDetailInner params={params} searchParams={searchParams} />
    </Suspense>
  );
}
