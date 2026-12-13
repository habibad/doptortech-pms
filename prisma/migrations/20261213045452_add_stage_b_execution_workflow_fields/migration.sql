-- AlterTable
ALTER TABLE "deliverables" ADD COLUMN     "deliverable_type" VARCHAR(60) NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "reference_url" VARCHAR(500);

-- AlterTable
ALTER TABLE "project_sales_briefs" ADD COLUMN     "expected_deliverables" TEXT,
ADD COLUMN     "important_deadlines" TEXT,
ADD COLUMN     "reference_links" TEXT;

-- AlterTable
ALTER TABLE "project_updates" ADD COLUMN     "task_id" UUID;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "client_approval_notes" TEXT,
ADD COLUMN     "client_approval_reference" VARCHAR(255),
ADD COLUMN     "client_approval_status" VARCHAR(40),
ADD COLUMN     "delivery_confirmation_notes" TEXT;

-- AlterTable
ALTER TABLE "scope_change_requests" ADD COLUMN     "change_source" VARCHAR(60) NOT NULL DEFAULT 'CLIENT_REQUEST',
ADD COLUMN     "impact_summary" TEXT,
ADD COLUMN     "review_notes" TEXT,
ADD COLUMN     "task_weight_adjustments" JSONB;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "blocker_reason" TEXT,
ADD COLUMN     "completed_at" TIMESTAMPTZ(6),
ADD COLUMN     "previous_progress_percent" DECIMAL(5,2),
ADD COLUMN     "started_at" TIMESTAMPTZ(6),
ADD COLUMN     "submitted_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "project_updates_task_id_idx" ON "project_updates"("task_id");

-- AddForeignKey
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Align TaskStatus progress mappings with Stage B business rules
UPDATE "task_statuses" SET "progress_percent" = 0.00 WHERE "code" = 'TODO';
UPDATE "task_statuses" SET "progress_percent" = 50.00 WHERE "code" = 'IN_PROGRESS';
UPDATE "task_statuses" SET "progress_percent" = 80.00 WHERE "code" = 'SUBMITTED_UNDER_REVIEW';
UPDATE "task_statuses" SET "progress_percent" = 50.00 WHERE "code" = 'REVISION_REQUIRED';
UPDATE "task_statuses" SET "progress_percent" = 100.00 WHERE "code" = 'APPROVED_COMPLETED';
UPDATE "task_statuses" SET "progress_percent" = 0.00 WHERE "code" = 'BLOCKED';

-- Row-level CHECK constraints for Stage B execution & client approval
ALTER TABLE "tasks"
ADD CONSTRAINT "tasks_prev_progress_chk"
CHECK ("previous_progress_percent" IS NULL OR ("previous_progress_percent" >= 0 AND "previous_progress_percent" <= 100));

ALTER TABLE "projects"
ADD CONSTRAINT "projects_client_approval_status_chk"
CHECK ("client_approval_status" IS NULL OR "client_approval_status" IN ('APPROVED', 'REVISION_REQUESTED'));

-- Concurrency-safe deferred constraint trigger enforcing active TaskAssignment contribution_share SUM = 100.00%
CREATE OR REPLACE FUNCTION "fn_check_task_contribution_share_for_id"(p_task_id UUID)
RETURNS VOID AS $$
DECLARE
  v_active_count INT;
  v_total_share NUMERIC(7, 2);
BEGIN
  IF p_task_id IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1 FROM "tasks" WHERE "id" = p_task_id FOR UPDATE;

  SELECT COUNT(*), COALESCE(SUM("contribution_share"), 0)
  INTO v_active_count, v_total_share
  FROM "task_assignments"
  WHERE "task_id" = p_task_id
    AND "ended_at" IS NULL;

  IF v_active_count > 0 AND v_total_share <> 100.00 THEN
    RAISE EXCEPTION 'Active task contribution shares for task (%) must total exactly 100.00%% before commit (found: % %% across % active assignment(s)).',
      p_task_id, v_total_share, v_active_count;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "fn_validate_task_contribution_share"()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."task_id" IS DISTINCT FROM NEW."task_id" THEN
    PERFORM "fn_check_task_contribution_share_for_id"(OLD."task_id");
  END IF;
  PERFORM "fn_check_task_contribution_share_for_id"(COALESCE(NEW."task_id", OLD."task_id"));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "trg_validate_task_contribution_share"
AFTER INSERT OR UPDATE OF "task_id", "contribution_share", "ended_at" OR DELETE ON "task_assignments"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_task_contribution_share"();
