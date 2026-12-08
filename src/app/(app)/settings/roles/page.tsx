import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_PREVIEW_CONFIG } from "@/config/navigation";
import type { PreviewRole } from "@/data";

export default function RolesManagementPage() {
  const roles = Object.keys(ROLE_PREVIEW_CONFIG) as PreviewRole[];

  return (
    <PageContainer>
      <PageHeader
        title="Role Management"
        description="Agency RBAC roles and strict project assignment authorities."
        actions={
          <Button size="sm" variant="outline" render={<Link href="/settings/permissions" />}>
            View Permission Matrix
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {roles.map((roleKey) => {
          const cfg = ROLE_PREVIEW_CONFIG[roleKey];
          return (
            <Card key={roleKey}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{cfg.label}</CardTitle>
                  <Badge variant="outline">{cfg.shortLabel}</Badge>
                </div>
                <CardDescription className="text-xs">{cfg.summary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                <div>Launch Projects: {cfg.canLaunchProject ? "Yes" : "No"}</div>
                <div>Assign PM &amp; SM: {cfg.canAssignPmSm ? "Yes" : "No"}</div>
                <div>Assign Developers: {cfg.canAssignDevelopers ? "Yes" : "No"}</div>
                <div>Assign Sales Member: {cfg.canAssignSalesMember ? "Yes" : "No"}</div>
                <div>Approve Cancellations: {cfg.canApproveCancellation ? "Yes" : "No"}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
