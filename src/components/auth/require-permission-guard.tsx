import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { LoadingSpinner } from "@/components/feedback/loading-spinner";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  requireAuthenticatedUser,
  type PermissionCode,
} from "@/server/security";

interface RequirePermissionGuardProps {
  children: ReactNode;
  permission?: PermissionCode;
  anyOf?: readonly PermissionCode[];
  allOf?: readonly PermissionCode[];
  title?: string;
  description?: string;
}

async function PermissionGate({
  children,
  permission,
  anyOf,
  allOf,
  title,
  description,
}: RequirePermissionGuardProps) {
  await connection();

  let actor;
  try {
    actor = await requireAuthenticatedUser(getPrisma());
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      return <AccessDeniedView title={title} description={description} />;
    }
    throw error;
  }

  let permitted = true;
  if (permission) {
    permitted = hasPermission(actor, permission);
  } else if (anyOf && anyOf.length > 0) {
    permitted = hasAnyPermission(actor, anyOf);
  } else if (allOf && allOf.length > 0) {
    permitted = hasAllPermissions(actor, allOf);
  }

  if (!permitted) {
    return <AccessDeniedView title={title} description={description} />;
  }

  return <>{children}</>;
}

/**
 * Server-only route boundary guard evaluating PostgreSQL permissions behind `<Suspense>`
 * (compatible with Next.js 16 `cacheComponents: true`).
 */
export function RequirePermissionGuard(props: RequirePermissionGuardProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <LoadingSpinner label="Verifying access permissions..." />
        </div>
      }
    >
      <PermissionGate {...props} />
    </Suspense>
  );
}
