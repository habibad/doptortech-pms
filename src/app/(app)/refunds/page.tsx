"use client";

import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  REFUNDS,
  getCancellationById,
  getProjectById,
  type RefundRecord,
} from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function RefundsPage() {
  const columns: DataTableColumn<RefundRecord>[] = [
    {
      key: "code",
      header: "Refund ID",
      cell: (row) => <span className="font-mono text-xs font-semibold">{row.refundCode}</span>,
    },
    {
      key: "project",
      header: "Project",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        return (
          <Link href={`/projects/${row.projectId}`} className="font-medium text-primary hover:underline">
            {prj?.projectCode} — {prj?.title}
          </Link>
        );
      },
    },
    {
      key: "cancellation",
      header: "Cancellation",
      cell: (row) => {
        const can = getCancellationById(row.cancellationId);
        return (
          <Link href={`/cancellations/${row.cancellationId}`} className="font-mono text-xs hover:underline">
            {can?.cancellationCode}
          </Link>
        );
      },
    },
    {
      key: "amount",
      header: "Refund Amount",
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.refundAmount, row.currency)}
        </span>
      ),
    },
    {
      key: "pct",
      header: "Refund %",
      cell: (row) => <span className="tabular-nums">{row.refundPercentage}%</span>,
    },
    {
      key: "ref",
      header: "Payment Reference",
      cell: (row) => <span className="font-mono text-xs text-muted-foreground">{row.paymentReference}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "processedAt",
      header: "Processed Date",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.processedAt ? formatDate(row.processedAt) : "Pending"}
        </span>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Refund Tracking"
        description="Financial refund tracking linked to Admin-approved project cancellations."
      />

      <DataTable data={REFUNDS} columns={columns} getRowId={(row) => row.id} />
    </PageContainer>
  );
}
