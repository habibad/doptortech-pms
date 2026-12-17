import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { getSystemAdministrationOverview } from "@/modules/users/services/settings-admin.service";
import { authorizePermission, PERMISSION_CODES } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

async function RolesManagementContent() {
  await connection();

  const prisma = getPrisma();
  let actor;
  try {
    actor = await authorizePermission(PERMISSION_CODES.SYSTEM_MANAGE, {
      db: prisma,
      entityType: "ROLE",
      operation: "view_roles_management_page",
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      return <AccessDeniedView />;
    }
    throw error;
  }

  const overview = await getSystemAdministrationOverview(
    prisma,
    createServiceContext(actor),
  );

  return (
    <PageContainer>
      <PageHeader
        title="Canonical Role Directory"
        description="Read-only view of the six canonical RBAC roles seeded in PostgreSQL and their live database permission grants."
        actions={
          <Button size="sm" variant="outline" render={<Link href="/settings/permissions" />}>
            View Permission Matrix
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {overview.roles.map((role) => (
          <Card key={role.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{role.name}</CardTitle>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {role.code}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                {role.description ?? "Canonical agency role."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-2">
                <span className="text-muted-foreground">Active Assigned Users</span>
                <span className="font-semibold tabular-nums">{role.assignedUserCount}</span>
              </div>
              <div className="flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-2">
                <span className="text-muted-foreground">Database Permissions</span>
                <span className="font-semibold tabular-nums">{role.permissions.length}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {role.permissions.map((perm) => (
                  <Badge key={perm.id} variant="secondary" className="font-mono text-[10px]">
                    {perm.code}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}

export default function RolesManagementPage() {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={5} />
        </PageContainer>
      }
    >
      <RolesManagementContent />
    </Suspense>
  );
}
