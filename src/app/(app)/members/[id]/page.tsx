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
import { MemberProfileView } from "@/modules/users/components/member-profile-view";
import { assertCanReadMemberProfile, requireAuthenticatedUser } from "@/server/security";

async function MemberDetailInner({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;

  let actor;
  try {
    actor = await requireAuthenticatedUser(getPrisma());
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
          title="Invalid member identifier"
          description="The requested member profile ID is not a valid UUID."
          action={
            <Button variant="outline" render={<Link href="/dashboard" />}>
              Return to Dashboard
            </Button>
          }
        />
      </PageContainer>
    );
  }

  try {
    await assertCanReadMemberProfile(getPrisma(), actor, parsedId.data);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return (
        <AccessDeniedView
          title="Access Denied (403)"
          description="You do not have permission to view another employee's member profile."
        />
      );
    }
    throw error;
  }

  return <MemberProfileView employeeId={parsedId.data} />;
}

export default function MemberDetailPage({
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
      <MemberDetailInner params={params} />
    </Suspense>
  );
}
