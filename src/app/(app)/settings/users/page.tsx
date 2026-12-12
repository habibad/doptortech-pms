import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageContainer } from "@/components/shared/page-container";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { UserManagementView } from "@/modules/users/components/user-management-view";
import { authorizePermission, PERMISSION_CODES } from "@/server/security";

async function UsersPageContent() {
  await connection();

  let actorUserId: string | null = null;
  let denied = false;

  try {
    const actor = await authorizePermission(PERMISSION_CODES.SYSTEM_MANAGE, {
      db: getPrisma(),
      entityType: "EMPLOYEE",
      operation: "view_users_management_page",
    });
    actorUserId = actor.userId;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      denied = true;
    } else {
      throw error;
    }
  }

  if (denied || !actorUserId) {
    return (
      <AccessDeniedView
        title="Access Denied (403) — System Administration Required"
        description="Only authorized administrators holding system:manage permission may manage employee accounts and canonical roles."
      />
    );
  }

  return <UserManagementView currentUserId={actorUserId} />;
}

export default function UsersSettingsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <UsersPageContent />
    </Suspense>
  );
}
