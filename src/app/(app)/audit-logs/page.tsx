import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccessDeniedView } from "@/components/feedback/access-denied-view";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageContainer } from "@/components/shared/page-container";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { AuditLogsView } from "@/modules/audit/components/audit-logs-view";
import { authorizePermission, PERMISSION_CODES } from "@/server/security";

async function AuditLogsPageContent() {
  await connection();

  let denied = false;

  try {
    await authorizePermission(PERMISSION_CODES.AUDIT_READ, {
      db: getPrisma(),
      entityType: "AUDIT_LOG",
      operation: "view_audit_logs_page",
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      denied = true;
    } else {
      throw error;
    }
  }

  if (denied) {
    return (
      <AccessDeniedView
        title="Access Denied (403) — Audit Access Restricted"
        description="You do not hold the audit:read permission required to view system and security audit logs."
      />
    );
  }

  return <AuditLogsView />;
}

export default function AuditLogsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <AuditLogsPageContent />
    </Suspense>
  );
}
