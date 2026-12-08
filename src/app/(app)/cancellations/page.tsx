"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  PROJECT_CANCELLATIONS,
  getClientById,
  getMemberById,
  getProjectById,
  type ProjectCancellation,
} from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function CancellationsPage() {
  const router = useRouter();

  const columns: DataTableColumn<ProjectCancellation>[] = [
    {
      key: "code",
      header: "Case ID",
      cell: (row) => (
        <Link
          href={`/cancellations/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.cancellationCode}
        </Link>
      ),
    },
    {
      key: "project",
      header: "Project & Client",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        const client = prj ? getClientById(prj.clientId) : undefined;
        return (
          <div>
            <div className="font-medium">{prj?.title}</div>
            <div className="text-xs text-muted-foreground">
              {prj?.projectCode} · {client?.companyName}
            </div>
          </div>
        );
      },
    },
    {
      key: "reason",
      header: "Reason",
      cell: (row) => <span className="text-xs">{row.reasonName}</span>,
    },
    {
      key: "requestedBy",
      header: "Requested By",
      cell: (row) => <span className="text-xs">{getMemberById(row.requestedById)?.name}</span>,
    },
    {
      key: "approval",
      header: "Approval Status",
      cell: (row) => <StatusBadge status={row.approvalStatus} />,
    },
    {
      key: "value",
      header: "Original Value",
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.originalProjectValue, row.currency)}
        </span>
      ),
    },
    {
      key: "refundStatus",
      header: "Refund Status",
      cell: (row) => <StatusBadge status={row.refundStatus} />,
    },
    {
      key: "date",
      header: "Date",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {formatDate(row.cancelledAt ?? row.requestedAt)}
        </span>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Project Cancellations"
        description="Cancellation governance requiring Admin / CEO approval and 100% KPI responsibility allocation."
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/cancellations/allocations" />}>
              Responsibility Allocation
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/refunds" />}>
              Refund Tracking
            </Button>
          </>
        }
      />

      <DataTable
        data={PROJECT_CANCELLATIONS}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/cancellations/${row.id}`)}
      />
    </PageContainer>
  );
}
