-- CreateEnum
CREATE TYPE "HighPriorityEscalationStatus" AS ENUM ('ACTIVE', 'RESOLVED');

-- AlterTable
ALTER TABLE "project_priority_history" ADD COLUMN "reason" TEXT;

-- CreateTable
CREATE TABLE "project_high_priority_cases" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "escalated_by" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "previous_priority" "PriorityLevel" NOT NULL,
    "escalated_priority" "PriorityLevel" NOT NULL DEFAULT 'HIGH',
    "status" "HighPriorityEscalationStatus" NOT NULL DEFAULT 'ACTIVE',
    "escalated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_reminder_day_sent" INTEGER NOT NULL DEFAULT 0,
    "last_reminder_sent_at" TIMESTAMPTZ(6),
    "resolved_by" UUID,
    "solved_by_developer_id" UUID,
    "resolution_summary" TEXT,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_high_priority_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_high_priority_acknowledgements" (
    "id" UUID NOT NULL,
    "escalation_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "note" TEXT,
    "acknowledged_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_high_priority_acknowledgements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_high_priority_cases_project_id_escalated_at_idx" ON "project_high_priority_cases"("project_id", "escalated_at" DESC);

-- CreateIndex
CREATE INDEX "project_high_priority_cases_status_escalated_at_idx" ON "project_high_priority_cases"("status", "escalated_at");

-- Enforce at most one ACTIVE High Priority escalation per project
CREATE UNIQUE INDEX "project_high_priority_cases_one_active_per_project_uidx"
ON "project_high_priority_cases"("project_id")
WHERE "status" = 'ACTIVE';

-- CreateIndex
CREATE INDEX "project_high_priority_acknowledgements_employee_id_acknowled_idx" ON "project_high_priority_acknowledgements"("employee_id", "acknowledged_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "project_high_priority_acknowledgements_escalation_id_employee_key" ON "project_high_priority_acknowledgements"("escalation_id", "employee_id");

-- AddForeignKey
ALTER TABLE "project_high_priority_cases" ADD CONSTRAINT "project_high_priority_cases_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_high_priority_cases" ADD CONSTRAINT "project_high_priority_cases_escalated_by_fkey" FOREIGN KEY ("escalated_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_high_priority_cases" ADD CONSTRAINT "project_high_priority_cases_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_high_priority_cases" ADD CONSTRAINT "project_high_priority_cases_solved_by_developer_id_fkey" FOREIGN KEY ("solved_by_developer_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_high_priority_acknowledgements" ADD CONSTRAINT "project_high_priority_acknowledgements_escalation_id_fkey" FOREIGN KEY ("escalation_id") REFERENCES "project_high_priority_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_high_priority_acknowledgements" ADD CONSTRAINT "project_high_priority_acknowledgements_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
