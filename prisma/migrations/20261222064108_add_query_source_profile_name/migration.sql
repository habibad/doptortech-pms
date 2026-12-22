-- AlterTable
ALTER TABLE "client_queries" ADD COLUMN     "source_profile_name" VARCHAR(120);

-- AlterTable
ALTER TABLE "notification_preferences" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "client_queries_lead_source_id_source_profile_name_idx" ON "client_queries"("lead_source_id", "source_profile_name");

-- RenameIndex
ALTER INDEX "notification_deliveries_channel_delivery_status_next_retry_at_i" RENAME TO "notification_deliveries_channel_delivery_status_next_retry__idx";

-- RenameIndex
ALTER INDEX "project_high_priority_acknowledgements_employee_id_acknowled_id" RENAME TO "project_high_priority_acknowledgements_employee_id_acknowle_idx";

-- RenameIndex
ALTER INDEX "project_high_priority_acknowledgements_escalation_id_employee_k" RENAME TO "project_high_priority_acknowledgements_escalation_id_employ_key";

-- RenameIndex
ALTER INDEX "responsibility_allocation_history_cancellation_id_created_at_id" RENAME TO "responsibility_allocation_history_cancellation_id_created_a_idx";
