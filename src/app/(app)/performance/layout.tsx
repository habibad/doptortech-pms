import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { LoadingSpinner } from "@/components/feedback/loading-spinner";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { assertCanReadEmployeeKpi, requireAuthenticatedUser } from "@/server/security";

async function PerformanceRouteGate({ children }: { children: ReactNode }) {
  await connection();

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

  try {
    await assertCanReadEmployeeKpi(prisma, actor);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return (
        <AccessDeniedView
          title="Access Denied (403)"
          description="An active employee profile or KPI review permission is required to view performance records."
        />
      );
    }
    throw error;
  }

  return <>{children}</>;
}

export default function PerformanceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <LoadingSpinner label="Verifying performance permissions..." />
        </div>
      }
    >
      <PerformanceRouteGate>{children}</PerformanceRouteGate>
    </Suspense>
  );
}
