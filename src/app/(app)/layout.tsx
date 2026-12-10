import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { LoadingSpinner } from "@/components/feedback/loading-spinner";
import { AppShell } from "@/components/layout/app-shell";
import { AuthSessionProvider } from "@/components/providers/auth-session-provider";
import { getPrisma } from "@/lib/prisma";
import { getCurrentAuthenticatedUser } from "@/server/auth";

async function AuthenticatedWorkspace({ children }: { children: ReactNode }) {
  await connection();
  const user = await getCurrentAuthenticatedUser(getPrisma());
  if (!user) {
    redirect("/login");
  }

  return (
    <AuthSessionProvider user={user}>
      <AppShell>{children}</AppShell>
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
