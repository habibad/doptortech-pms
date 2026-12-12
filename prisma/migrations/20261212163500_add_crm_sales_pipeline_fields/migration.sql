-- AlterEnum
ALTER TYPE "DealStatus" ADD VALUE 'LOST';

-- AlterEnum
ALTER TYPE "QueryStatus" ADD VALUE 'UNQUALIFIED';

-- AlterTable
ALTER TABLE "deals" ADD COLUMN     "loss_reason" TEXT,
ADD COLUMN     "lost_at" TIMESTAMPTZ(6),
ADD COLUMN     "notes" TEXT,
ALTER COLUMN "accepted_proposal_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "proposals" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "valid_until" DATE,
ADD COLUMN     "version_number" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "query_negotiations" (
    "id" UUID NOT NULL,
    "query_id" UUID NOT NULL,
    "proposal_id" UUID,
    "recorded_by" UUID NOT NULL,
    "previous_amount" DECIMAL(14,2),
    "revised_amount" DECIMAL(14,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "scope_notes" TEXT,
    "discussion_summary" TEXT NOT NULL,
    "agreed_terms" TEXT,
    "negotiated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "query_negotiations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "query_negotiations_query_id_negotiated_at_idx" ON "query_negotiations"("query_id", "negotiated_at" DESC);

-- CreateIndex
CREATE INDEX "query_negotiations_proposal_id_idx" ON "query_negotiations"("proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "proposals_query_id_version_number_key" ON "proposals"("query_id", "version_number");

-- AddForeignKey
ALTER TABLE "query_negotiations" ADD CONSTRAINT "query_negotiations_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_negotiations" ADD CONSTRAINT "query_negotiations_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_negotiations" ADD CONSTRAINT "query_negotiations_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom PostgreSQL Integrity Constraints (Stage 2.4A)
CREATE UNIQUE INDEX "clients_active_company_country_uniq"
ON "clients" (LOWER(TRIM("company_name")), LOWER(TRIM("country")))
WHERE "status" <> 'INACTIVE';

ALTER TABLE "deals"
ADD CONSTRAINT "deals_confirmed_requires_proposal_chk"
CHECK ("status" <> 'CONFIRMED' OR "accepted_proposal_id" IS NOT NULL);

ALTER TABLE "proposals"
ADD CONSTRAINT "proposals_version_positive_chk"
CHECK ("version_number" >= 1);

ALTER TABLE "query_negotiations"
ADD CONSTRAINT "query_negotiations_amounts_non_negative_chk"
CHECK (
  ("previous_amount" IS NULL OR "previous_amount" >= 0)
  AND ("revised_amount" IS NULL OR "revised_amount" >= 0)
);

ALTER TABLE "proposal_items"
ADD CONSTRAINT "proposal_items_amount_non_negative_chk"
CHECK ("amount" >= 0);

ALTER TABLE "deal_services"
ADD CONSTRAINT "deal_services_amount_non_negative_chk"
CHECK ("agreed_amount" >= 0);
