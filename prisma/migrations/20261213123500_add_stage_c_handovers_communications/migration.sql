-- CreateEnum
CREATE TYPE "HandoverStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'ACKNOWLEDGED', 'REJECTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "CommunicationChannel" ADD VALUE 'MEETING';
ALTER TYPE "CommunicationChannel" ADD VALUE 'OTHER';

-- DropIndex
DROP INDEX "sales_handover_notes_incoming_employee_id_acknowledged_at_idx";

-- AlterTable
ALTER TABLE "client_interactions" ADD COLUMN     "follow_up_completed_at" TIMESTAMPTZ(6),
ADD COLUMN     "is_manually_recorded" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "outcome" VARCHAR(255),
ADD COLUMN     "reference_url" VARCHAR(500),
ADD COLUMN     "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "sales_handover_notes" ADD COLUMN     "acknowledged_by" UUID,
ADD COLUMN     "acknowledgement_note" TEXT,
ADD COLUMN     "cancellation_reason" TEXT,
ADD COLUMN     "cancelled_at" TIMESTAMPTZ(6),
ADD COLUMN     "handover_title" VARCHAR(255),
ADD COLUMN     "reference_links" TEXT,
ADD COLUMN     "rejected_at" TIMESTAMPTZ(6),
ADD COLUMN     "rejection_reason" TEXT,
ADD COLUMN     "status" "HandoverStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "submitted_at" TIMESTAMPTZ(6),
ADD COLUMN     "supersedes_handover_id" UUID,
ADD COLUMN     "unresolved_issues" TEXT,
ADD COLUMN     "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "next_followup_at" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "client_interactions_next_followup_at_follow_up_completed_at_idx" ON "client_interactions"("next_followup_at", "follow_up_completed_at");

-- CreateIndex
CREATE UNIQUE INDEX "sales_handover_notes_supersedes_handover_id_key" ON "sales_handover_notes"("supersedes_handover_id");

-- CreateIndex
CREATE INDEX "sales_handover_notes_project_id_status_handover_at_idx" ON "sales_handover_notes"("project_id", "status", "handover_at" DESC);

-- CreateIndex
CREATE INDEX "sales_handover_notes_outgoing_employee_id_status_idx" ON "sales_handover_notes"("outgoing_employee_id", "status");

-- CreateIndex
CREATE INDEX "sales_handover_notes_incoming_employee_id_status_acknowledg_idx" ON "sales_handover_notes"("incoming_employee_id", "status", "acknowledged_at");

-- Partial unique index preventing duplicate active (DRAFT/SUBMITTED) handovers per project & employee pair
CREATE UNIQUE INDEX "sales_handover_one_active_per_pair_idx"
ON "sales_handover_notes"("project_id", "outgoing_employee_id", "incoming_employee_id")
WHERE "status" IN ('DRAFT', 'SUBMITTED');

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_acknowledged_by_fkey" FOREIGN KEY ("acknowledged_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_supersedes_handover_id_fkey" FOREIGN KEY ("supersedes_handover_id") REFERENCES "sales_handover_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Stage C Integrity Constraints
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_no_self_chk"
CHECK ("outgoing_employee_id" <> "incoming_employee_id");

ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_submitted_mandatory_chk"
CHECK (
  "status" NOT IN ('SUBMITTED', 'ACKNOWLEDGED')
  OR (
    length(btrim("last_communication")) > 0
    AND length(btrim("conversation_status")) > 0
    AND length(btrim("latest_requirements")) > 0
    AND length(btrim("pending_actions")) > 0
    AND "next_followup_at" IS NOT NULL
  )
);

ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_ack_designated_incoming_chk"
CHECK (
  "status" <> 'ACKNOWLEDGED'
  OR (
    "acknowledged_at" IS NOT NULL
    AND "acknowledged_by" IS NOT NULL
    AND "acknowledged_by" = "incoming_employee_id"
  )
);
