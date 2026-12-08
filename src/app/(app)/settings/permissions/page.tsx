import { CheckIcon, MinusIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROLE_PREVIEW_CONFIG } from "@/config/navigation";
import type { PreviewRole } from "@/data";

const MATRIX_ROWS: {
  capability: string;
  check: (role: PreviewRole) => boolean;
}[] = [
  {
    capability: "Create & Edit Client Queries",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canCreateQuery,
  },
  {
    capability: "Launch Confirmed Deals as Projects",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canLaunchProject,
  },
  {
    capability: "Assign Project Manager & Sales Manager",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canAssignPmSm,
  },
  {
    capability: "Assign Primary, Secondary & Additional Developers",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canAssignDevelopers,
  },
  {
    capability: "Assign Dedicated Sales Member",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canAssignSalesMember,
  },
  {
    capability: "Manage Milestones & Tasks",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canManageMilestonesTasks,
  },
  {
    capability: "Submit Sales Shift Handovers",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canSubmitHandover,
  },
  {
    capability: "Submit Engineering Deliverables",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canSubmitDeliverable,
  },
  {
    capability: "Approve Cancellations & Responsibility Allocation",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canApproveCancellation,
  },
  {
    capability: "Manage Users, Roles & System Settings",
    check: (r) => ROLE_PREVIEW_CONFIG[r].canManageSystem,
  },
];

export default function PermissionsMatrixPage() {
  const roles = Object.keys(ROLE_PREVIEW_CONFIG) as PreviewRole[];

  return (
    <PageContainer>
      <PageHeader
        title="Permissions Matrix"
        description="Visual RBAC permission overview enforcing agency workflow separation of duties."
      />

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="min-w-[260px]">Permission / Capability</TableHead>
                {roles.map((r) => (
                  <TableHead key={r} className="text-center text-xs">
                    {ROLE_PREVIEW_CONFIG[r].shortLabel}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {MATRIX_ROWS.map((row) => (
                <TableRow key={row.capability}>
                  <TableCell className="text-xs font-medium">{row.capability}</TableCell>
                  {roles.map((r) => (
                    <TableCell key={r} className="text-center">
                      {row.check(r) ? (
                        <CheckIcon className="mx-auto size-4 text-emerald-600" />
                      ) : (
                        <MinusIcon className="mx-auto size-4 text-muted-foreground/40" />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
