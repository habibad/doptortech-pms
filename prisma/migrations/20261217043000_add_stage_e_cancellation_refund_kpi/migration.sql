-- AlterEnum
ALTER TYPE "RefundStatus" ADD VALUE IF NOT EXISTS 'FAILED';

-- AlterTable: DeliverableReview revision attribution
ALTER TABLE "deliverable_reviews"
ADD COLUMN "revision_cause" VARCHAR(60),
ADD COLUMN "is_developer_fault" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: ProjectCancellation rejection & evidence metadata
ALTER TABLE "project_cancellations"
ADD COLUMN "evidence_reference" VARCHAR(500),
ADD COLUMN "rejected_by" UUID,
ADD COLUMN "rejected_at" TIMESTAMPTZ(6),
ADD COLUMN "rejection_reason" TEXT;

-- AlterTable: Refund lifecycle & audit metadata
ALTER TABLE "refunds"
ADD COLUMN "requested_by" UUID,
ADD COLUMN "approved_by" UUID,
ADD COLUMN "approved_at" TIMESTAMPTZ(6),
ADD COLUMN "refund_reason" TEXT,
ADD COLUMN "payment_method" VARCHAR(80),
ADD COLUMN "failure_reason" TEXT,
ADD COLUMN "rejection_reason" TEXT;

-- AlterTable: EmployeeKpiResult historical snapshots & versioning
ALTER TABLE "employee_kpi_results"
ADD COLUMN "calculation_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "is_latest" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "calculated_by" UUID,
ADD COLUMN "published_by" UUID,
ADD COLUMN "notes" TEXT,
ADD COLUMN "calculation_evidence" JSONB;

-- CreateTable: ResponsibilityAllocationHistory (immutable allocation change trail)
CREATE TABLE "responsibility_allocation_history" (
    "id" UUID NOT NULL,
    "cancellation_id" UUID NOT NULL,
    "employee_id" UUID,
    "changed_by" UUID NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "old_share" DECIMAL(5,2),
    "new_share" DECIMAL(5,2),
    "justification" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "responsibility_allocation_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable: RefundTransactionEvent (immutable financial refund audit ledger)
CREATE TABLE "refund_transaction_events" (
    "id" UUID NOT NULL,
    "refund_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "event_type" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "payment_method" VARCHAR(80),
    "payment_reference" VARCHAR(120),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refund_transaction_events_pkey" PRIMARY KEY ("id")
);

-- DropIndex & Replace Unique on EmployeeKpiResult for versioned historical snapshots
DROP INDEX IF EXISTS "employee_kpi_results_employee_id_role_id_period_id_formula__key";
CREATE UNIQUE INDEX "employee_kpi_results_employee_id_role_id_period_id_formula__key"
ON "employee_kpi_results"("employee_id", "role_id", "period_id", "formula_version_id", "calculation_version");

CREATE INDEX "employee_kpi_results_employee_id_period_id_is_latest_idx"
ON "employee_kpi_results"("employee_id", "period_id", "is_latest");

-- Partial Unique Indexes: prevent duplicate active/approved cancellations and duplicate published KPI snapshots
CREATE UNIQUE INDEX "project_cancellations_one_active_per_project_uidx"
ON "project_cancellations"("project_id")
WHERE "status" IN ('PENDING_ADMIN_APPROVAL', 'APPROVED');

CREATE UNIQUE INDEX "employee_kpi_results_one_published_uidx"
ON "employee_kpi_results"("employee_id", "role_id", "period_id", "formula_version_id")
WHERE "result_status" = 'PUBLISHED';

-- CreateIndex
CREATE INDEX "responsibility_allocation_history_cancellation_id_created_at_idx"
ON "responsibility_allocation_history"("cancellation_id", "created_at");

CREATE INDEX "refund_transaction_events_refund_id_created_at_idx"
ON "refund_transaction_events"("refund_id", "created_at");

-- AddForeignKey
ALTER TABLE "project_cancellations"
ADD CONSTRAINT "project_cancellations_rejected_by_fkey"
FOREIGN KEY ("rejected_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT "refunds_requested_by_fkey"
FOREIGN KEY ("requested_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT "refunds_approved_by_fkey"
FOREIGN KEY ("approved_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_kpi_results"
ADD CONSTRAINT "employee_kpi_results_calculated_by_fkey"
FOREIGN KEY ("calculated_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_kpi_results"
ADD CONSTRAINT "employee_kpi_results_published_by_fkey"
FOREIGN KEY ("published_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "responsibility_allocation_history"
ADD CONSTRAINT "responsibility_allocation_history_cancellation_id_fkey"
FOREIGN KEY ("cancellation_id") REFERENCES "project_cancellations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "responsibility_allocation_history"
ADD CONSTRAINT "responsibility_allocation_history_changed_by_fkey"
FOREIGN KEY ("changed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "refund_transaction_events"
ADD CONSTRAINT "refund_transaction_events_refund_id_fkey"
FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "refund_transaction_events"
ADD CONSTRAINT "refund_transaction_events_actor_id_fkey"
FOREIGN KEY ("actor_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Trigger update: Lock allocations once cancellation is APPROVED or REJECTED
CREATE OR REPLACE FUNCTION "fn_lock_approved_responsibility_allocations"()
RETURNS TRIGGER AS $$
DECLARE
  v_status "CancellationApprovalStatus";
  v_cancellation_id UUID;
BEGIN
  v_cancellation_id := COALESCE(NEW."cancellation_id", OLD."cancellation_id");

  SELECT "status" INTO v_status
  FROM "project_cancellations"
  WHERE "id" = v_cancellation_id
  FOR UPDATE;

  IF v_status IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Cannot modify responsibility allocations after cancellation is %.', v_status;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Trigger update: Cumulative Refunds exclude REJECTED and FAILED attempts, while locking project_cancellations FOR UPDATE
CREATE OR REPLACE FUNCTION "fn_validate_cumulative_refunds"()
RETURNS TRIGGER AS $$
DECLARE
  v_approved_refund NUMERIC(14, 2);
  v_original_value NUMERIC(14, 2);
  v_cancellation_status "CancellationApprovalStatus";
  v_existing_total NUMERIC(14, 2);
BEGIN
  IF NEW."status"::text NOT IN ('REJECTED', 'FAILED') THEN
    SELECT "approved_refund_amount", "original_project_value", "status"
    INTO v_approved_refund, v_original_value, v_cancellation_status
    FROM "project_cancellations"
    WHERE "id" = NEW."cancellation_id"
    FOR UPDATE;

    IF v_cancellation_status <> 'APPROVED' THEN
      RAISE EXCEPTION 'Refunds can only be issued for APPROVED project cancellations (current: %).',
        v_cancellation_status;
    END IF;

    SELECT COALESCE(SUM("refund_amount"), 0)
    INTO v_existing_total
    FROM "refunds"
    WHERE "cancellation_id" = NEW."cancellation_id"
      AND "status"::text NOT IN ('REJECTED', 'FAILED')
      AND "id" <> NEW."id";

    IF (v_existing_total + NEW."refund_amount") > v_approved_refund THEN
      RAISE EXCEPTION 'Cumulative refunds (% + %) exceed approved refund amount (%).',
        v_existing_total, NEW."refund_amount", v_approved_refund;
    END IF;

    IF (v_existing_total + NEW."refund_amount") > v_original_value THEN
      RAISE EXCEPTION 'Cumulative refunds exceed original project value (%).',
        v_original_value;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Protect PUBLISHED KPI snapshots from overwrite or deletion
CREATE OR REPLACE FUNCTION "fn_protect_published_kpi_snapshot"()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."result_status" = 'PUBLISHED' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Published KPI snapshots are immutable and cannot be deleted.';
    END IF;
    RAISE EXCEPTION 'Published KPI snapshots are immutable and cannot be modified or overwritten.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_protect_published_kpi_snapshot"
BEFORE UPDATE OR DELETE ON "employee_kpi_results"
FOR EACH ROW
EXECUTE FUNCTION "fn_protect_published_kpi_snapshot"();
