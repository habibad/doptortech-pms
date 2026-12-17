import Link from "next/link";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { uuidSchema } from "@/lib/validations";
import { TeamDetailView } from "@/modules/users/components/team-detail-view";

async function TeamDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) {
    return (
      <PageContainer>
        <EmptyState
          title="Invalid team identifier"
          description="The requested team ID is not a valid UUID."
          action={
            <Button variant="outline" render={<Link href="/teams" />}>
              Back to Teams
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return <TeamDetailView teamId={parsed.data} />;
}

export default function TeamDetailPage({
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
      <TeamDetailInner params={params} />
    </Suspense>
  );
}
