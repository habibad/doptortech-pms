import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { LoadingSpinner } from "@/components/feedback/loading-spinner";
import { AppShell } from "@/components/layout/app-shell";
import { AuthSessionProvider } from "@/components/providers/auth-session-provider";
import { NotificationsProvider } from "@/components/providers/notifications-provider";
import { RolePreviewProvider } from "@/components/providers/role-preview-provider";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { requireAuthenticatedUser } from "@/server/security";

async function AuthenticatedWorkspace({ children }: { children: ReactNode }) {
  await connection();

  let authContext;
  try {
    authContext = await requireAuthenticatedUser(getPrisma());
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      return (
        <AccessDeniedView
          title="Role Assignment Required"
          description="Your account does not currently have a valid canonical role assigned. Contact an administrator."
        />
      );
    }
    throw error;
  }

  return (
    <AuthSessionProvider user={authContext}>
      <RolePreviewProvider>
        <NotificationsProvider>
          <AppShell>{children}</AppShell>
        </NotificationsProvider>
      </RolePreviewProvider>
    </AuthSessionProvider>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <LoadingSpinner label="Verifying workspace session..." />
        </div>
      }
    >
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}
