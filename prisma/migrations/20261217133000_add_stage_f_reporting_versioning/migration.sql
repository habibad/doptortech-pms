-- CreateEnum
CREATE TYPE "ReportType" AS ENUM (
  'MONTHLY_EXECUTIVE',
  'SALES_CRM',
  'PROJECT_DELIVERY',
  'EMPLOYEE_PERFORMANCE',
  'CANCELLATION_REFUND'
);

-- AlterTable: MonthlyReport versioned snapshots, timezone & immutability metadata
ALTER TABLE "monthly_reports"
ADD COLUMN "report_type" "ReportType" NOT NULL DEFAULT 'MONTHLY_EXECUTIVE',
ADD COLUMN "reporting_timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Dhaka',
ADD COLUMN "is_latest" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "notes" TEXT,
ADD COLUMN "filters_json" JSONB,
ADD COLUMN "snapshot_payload" JSONB;

-- Replace legacy unique constraint to support multiple report types & versions per period
DROP INDEX IF EXISTS "monthly_reports_period_id_version_number_key";
CREATE UNIQUE INDEX "monthly_reports_period_id_report_type_version_number_key"
ON "monthly_reports"("period_id", "report_type", "version_number");

CREATE INDEX "monthly_reports_period_id_report_type_is_latest_idx"
ON "monthly_reports"("period_id", "report_type", "is_latest");

CREATE INDEX "monthly_reports_report_status_published_at_idx"
ON "monthly_reports"("report_status", "published_at" DESC);

-- Prevent concurrent draft duplication per (period_id, report_type)
CREATE UNIQUE INDEX "monthly_reports_one_draft_per_scope_uidx"
ON "monthly_reports"("period_id", "report_type")
WHERE "report_status" = 'DRAFT';

-- Reporting query indexes aligned to exact business timestamp rules
CREATE INDEX IF NOT EXISTS "client_queries_received_at_idx" ON "client_queries"("received_at");
CREATE INDEX IF NOT EXISTS "client_queries_qualified_at_idx" ON "client_queries"("qualified_at");
CREATE INDEX IF NOT EXISTS "deals_status_confirmed_at_idx" ON "deals"("status", "confirmed_at");
CREATE INDEX IF NOT EXISTS "deals_status_lost_at_idx" ON "deals"("status", "lost_at");
CREATE INDEX IF NOT EXISTS "projects_launch_date_idx" ON "projects"("launch_date");
CREATE INDEX IF NOT EXISTS "projects_delivered_at_idx" ON "projects"("delivered_at");
CREATE INDEX IF NOT EXISTS "projects_cancelled_at_idx" ON "projects"("cancelled_at");
CREATE INDEX IF NOT EXISTS "project_cancellations_cancelled_at_idx" ON "project_cancellations"("cancelled_at");
CREATE INDEX IF NOT EXISTS "refunds_status_processed_at_idx" ON "refunds"("status", "processed_at");

CREATE OR REPLACE FUNCTION "fn_protect_published_monthly_report"()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."report_status" = 'PUBLISHED' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Published monthly reports are immutable and cannot be deleted.';
    END IF;
    IF OLD."is_latest" = true
      AND NEW."is_latest" = false
      AND NEW."report_status" = OLD."report_status"
      AND NEW."period_id" = OLD."period_id"
      AND NEW."report_type" = OLD."report_type"
      AND NEW."reporting_timezone" = OLD."reporting_timezone"
      AND NEW."generated_by" = OLD."generated_by"
      AND NEW."published_by" IS NOT DISTINCT FROM OLD."published_by"
      AND NEW."version_number" = OLD."version_number"
      AND NEW."notes" IS NOT DISTINCT FROM OLD."notes"
      AND NEW."filters_json" IS NOT DISTINCT FROM OLD."filters_json"
      AND NEW."snapshot_payload" IS NOT DISTINCT FROM OLD."snapshot_payload"
      AND NEW."generated_at" = OLD."generated_at"
      AND NEW."published_at" IS NOT DISTINCT FROM OLD."published_at" THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Published monthly reports are immutable and cannot be modified or overwritten.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_protect_published_monthly_report"
BEFORE UPDATE OR DELETE ON "monthly_reports"
FOR EACH ROW
EXECUTE FUNCTION "fn_protect_published_monthly_report"();

-- Trigger: Protect child metric and employee summary rows belonging to a PUBLISHED MonthlyReport
CREATE OR REPLACE FUNCTION "fn_protect_published_monthly_report_children"()
RETURNS TRIGGER AS $$
DECLARE
  v_status "MonthlyReportStatus";
  v_report_id UUID;
BEGIN
  v_report_id := COALESCE(NEW."report_id", OLD."report_id");

  SELECT "report_status" INTO v_status
  FROM "monthly_reports"
  WHERE "id" = v_report_id;

  IF v_status = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Metrics and employee summaries of a PUBLISHED report are immutable.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_protect_published_monthly_employee_reports"
BEFORE INSERT OR UPDATE OR DELETE ON "monthly_employee_reports"
FOR EACH ROW
EXECUTE FUNCTION "fn_protect_published_monthly_report_children"();

CREATE TRIGGER "trg_protect_published_monthly_report_metrics"
BEFORE INSERT OR UPDATE OR DELETE ON "monthly_report_metrics"
FOR EACH ROW
EXECUTE FUNCTION "fn_protect_published_monthly_report_children"();
