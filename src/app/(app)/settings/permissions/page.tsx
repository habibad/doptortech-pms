import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckIcon, MinusIcon } from "lucide-react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { PageContainer } from "@/components/layout/page-container";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { getSystemAdministrationOverview } from "@/modules/users/services/settings-admin.service";
import { authorizePermission, PERMISSION_CODES } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

async function PermissionsMatrixContent() {
  await connection();

  const prisma = getPrisma();
  let actor;
  try {
    actor = await authorizePermission(PERMISSION_CODES.SYSTEM_MANAGE, {
      db: prisma,
      entityType: "PERMISSION",
      operation: "view_permissions_matrix_page",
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

  const grantedCodesByRoleId = new Map<string, Set<string>>(
    overview.roles.map((r) => [r.id, new Set(r.permissions.map((p) => p.code))]),
  );

  return (
    <PageContainer>
      <PageHeader
        title="Database Permission Matrix"
        description="Read-only view of all PostgreSQL permissions and role grants enforced across APIs and Server Components."
        badge={<Badge variant="outline">{overview.permissions.length} Seeded Permissions</Badge>}
        actions={
          <Button size="sm" variant="outline" render={<Link href="/settings/roles" />}>
            View Canonical Roles
          </Button>
        }
      />

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="min-w-[240px]">Permission Code</TableHead>
                <TableHead>Module</TableHead>
                {overview.roles.map((r) => (
                  <TableHead key={r.id} className="text-center text-xs">
                    {r.name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.permissions.map((perm) => (
                <TableRow key={perm.id}>
                  <TableCell className="font-mono text-xs font-medium">{perm.code}</TableCell>
                  <TableCell className="text-xs uppercase text-muted-foreground">
                    {perm.module}
                  </TableCell>
                  {overview.roles.map((role) => {
                    const allowed = grantedCodesByRoleId.get(role.id)?.has(perm.code) ?? false;
                    return (
                      <TableCell key={role.id} className="text-center">
                        {allowed ? (
                          <CheckIcon
                            className="mx-auto size-4 text-emerald-600"
                            aria-label={`${perm.code} granted to ${role.name}`}
                          />
                        ) : (
                          <MinusIcon
                            className="mx-auto size-4 text-muted-foreground/40"
                            aria-label={`${perm.code} not granted to ${role.name}`}
                          />
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </PageContainer>
  );
}

export default function PermissionsMatrixPage() {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <PermissionsMatrixContent />
    </Suspense>
  );
}
