import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROJECTS, getMemberById } from "@/data";

export default function AssignmentOverviewPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Assignment Responsibility Overview"
        description="Agency-wide governance matrix enforcing Project Assigner, Project Manager, and Sales Manager assignment boundaries."
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit">1. Project Assigner</Badge>
            <CardTitle className="text-sm">Launches &amp; Assigns Managers</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns <strong>Project Manager</strong> and <strong>Sales Manager</strong> at launch.
            Cannot directly assign Developers.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit" variant="secondary">
              2. Project Manager
            </Badge>
            <CardTitle className="text-sm">Developer Team Authority</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns <strong>Primary Developer</strong>, <strong>Secondary Developer</strong>, and{" "}
            <strong>Additional Developers</strong>. Primary/Secondary Developers never assign other
            developers.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit" variant="outline">
              3. Sales Manager
            </Badge>
            <CardTitle className="text-sm">Client Sales Continuity</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns dedicated <strong>Sales Member</strong> and ensures initial Client Sales Brief
            completeness.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Project Assignment Matrix</CardTitle>
          <CardDescription>Consistent across project cards, detail tabs, and member profiles</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {PROJECTS.map((p) => (
            <div
              key={p.id}
              className="grid grid-cols-1 gap-3 rounded-lg border p-3 text-xs md:grid-cols-12 md:items-center"
            >
              <div className="md:col-span-3">
                <Link
                  href={`/projects/${p.id}`}
                  className="font-mono font-semibold text-primary hover:underline"
                >
                  {p.projectCode}
                </Link>
                <div className="truncate font-medium text-foreground">{p.title}</div>
                <div className="mt-1">
                  <StatusBadge status={p.status} />
                </div>
              </div>
              <div className="md:col-span-2">
                <span className="text-muted-foreground">Assigner:</span>
                <div className="font-medium">{getMemberById(p.projectAssignerId)?.name}</div>
              </div>
              <div className="md:col-span-2">
                <span className="text-muted-foreground">PM (by Assigner):</span>
                <div className="font-medium">{getMemberById(p.projectManagerId)?.name}</div>
              </div>
              <div className="md:col-span-2">
                <span className="text-muted-foreground">SM / Sales Member:</span>
                <div className="font-medium">
                  {getMemberById(p.salesManagerId)?.name} / {getMemberById(p.salesMemberId)?.name}
                </div>
              </div>
              <div className="md:col-span-3">
                <span className="text-muted-foreground">Developers (by PM):</span>
                <div className="font-medium">
                  1° {getMemberById(p.primaryDeveloperId)?.name}
                  {p.secondaryDeveloperId
                    ? ` · 2° ${getMemberById(p.secondaryDeveloperId)?.name}`
                    : ""}
                  {p.additionalDeveloperIds.length > 0
                    ? ` · +${p.additionalDeveloperIds.map((id) => getMemberById(id)?.name).join(", ")}`
                    : ""}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
