import { connection, NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { exportPersistedReportCsv } from "@/modules/reports/services/report-snapshot.service";
import { withNoStoreHeaders } from "@/server/auth";
import { requireAuthenticatedUser } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  try {
    const { id } = await context.params;
    const prisma = getPrisma();
    const actor = await requireAuthenticatedUser(prisma);
    const ctx = createServiceContext(actor, request);
    const { filename, csvContent } = await exportPersistedReportCsv(prisma, ctx, id);
    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const res = new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
      },
    });
    return withNoStoreHeaders(res);
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/reports/[id]/export#GET"));
  }
}
