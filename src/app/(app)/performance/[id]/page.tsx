import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { uuidSchema } from "@/lib/validations";
import { EmployeeKpiDetailView } from "@/modules/performance/components/employee-kpi-detail-view";
import { assertCanReadEmployeeKpi, requireAuthenticatedUser } from "@/server/security";

async function EmployeePerformanceInner({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;

  const prisma = getPrisma();
  let actor;
  try {
    actor = await requireAuthenticatedUser(prisma);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      return <AccessDeniedView />;
    }
    throw error;
  }

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return (
      <PageContainer>
        <EmptyState
          title="Invalid employee identifier"
          description="The requested KPI profile ID is not a valid UUID."
          action={
            <Button variant="outline" render={<Link href="/performance" />}>
              Back to Employee Performance
            </Button>
          }
        />
      </PageContainer>
    );
  }

  try {
    await assertCanReadEmployeeKpi(prisma, actor, parsedId.data);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return (
        <AccessDeniedView
          title="Access Denied (403)"
          description="You can only access your own KPI performance record."
        />
      );
    }
    throw error;
  }

  return <EmployeeKpiDetailView employeeId={parsedId.data} />;
}

export default function MemberPerformanceDetailPage({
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
      <EmployeePerformanceInner params={params} />
    </Suspense>
  );
}
