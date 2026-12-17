import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  BellIcon,
  FileSearchIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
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

async function SettingsOverviewContent() {
  await connection();

  const prisma = getPrisma();
  let actor;
  try {
    actor = await authorizePermission(PERMISSION_CODES.SYSTEM_MANAGE, {
      db: prisma,
      entityType: "SYSTEM",
      operation: "view_system_settings_hub",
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
        title="System Administration"
        description="Read-only database governance summary and links to PostgreSQL-backed administration modules. Global workspace configuration is managed via environment configuration and database seeds."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" render={<Link href="/settings/users" />}>
              Users
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/settings/roles" />}>
              Roles
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/settings/permissions" />}>
              Permissions
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Active Employees</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {overview.summary.activeEmployeeCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {overview.summary.departmentCount} departments · {overview.summary.teamCount} active
            teams
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Database RBAC Matrix</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {overview.roles.length} Roles · {overview.permissions.length} Permissions
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Live canonical PostgreSQL authorization enforced on all endpoints.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Reporting &amp; Outbound Delivery</CardDescription>
            <CardTitle className="text-base">
              {overview.summary.reportingTimezone} · {overview.summary.defaultCurrency}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>SMTP Outbound:</span>
            <Badge variant={overview.summary.smtpConfigured ? "default" : "outline"}>
              {overview.summary.smtpConfigured ? "Configured" : "Not Configured"}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Link href="/settings/users" className="block">
          <Card className="h-full transition-colors hover:border-primary/40">
            <CardHeader>
              <UsersIcon className="mb-1 size-5 text-primary" />
              <CardTitle className="text-base">User &amp; Employee Management</CardTitle>
              <CardDescription>
                Onboard internal staff, manage account status, and update canonical role assignments.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/settings/roles" className="block">
          <Card className="h-full transition-colors hover:border-primary/40">
            <CardHeader>
              <ShieldCheckIcon className="mb-1 size-5 text-primary" />
              <CardTitle className="text-base">Canonical Roles</CardTitle>
              <CardDescription>
                Inspect the six seeded PostgreSQL roles, descriptions, and active user assignments.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/settings/permissions" className="block">
          <Card className="h-full transition-colors hover:border-primary/40">
            <CardHeader>
              <KeyRoundIcon className="mb-1 size-5 text-primary" />
              <CardTitle className="text-base">Permission Matrix</CardTitle>
              <CardDescription>
                Verify all {overview.permissions.length} seeded PostgreSQL permissions mapped to each
                role.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/notifications" className="block">
          <Card className="h-full transition-colors hover:border-primary/40">
            <CardHeader>
              <BellIcon className="mb-1 size-5 text-primary" />
              <CardTitle className="text-base">Notifications &amp; Email Outbox</CardTitle>
              <CardDescription>
                Manage your persisted notification preferences and retry queued email deliveries.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/audit-logs" className="block">
          <Card className="h-full transition-colors hover:border-primary/40">
            <CardHeader>
              <FileSearchIcon className="mb-1 size-5 text-primary" />
              <CardTitle className="text-base">Security &amp; Audit Logs</CardTitle>
              <CardDescription>
                Inspect immutable PostgreSQL audit records for authentication, workflow, and RBAC
                events.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>
    </PageContainer>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={5} />
        </PageContainer>
      }
    >
      <SettingsOverviewContent />
    </Suspense>
  );
}
