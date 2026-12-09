-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('ADMIN_CEO', 'PROJECT_ASSIGNER', 'PROJECT_MANAGER', 'SALES_MANAGER', 'SALES_MEMBER', 'DEVELOPER');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'CONTRACT', 'PART_TIME');

-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('ENTERPRISE', 'STARTUP', 'SMB', 'AGENCY_PARTNER');

-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('ACTIVE', 'PROSPECT', 'INACTIVE');

-- CreateEnum
CREATE TYPE "QueryStatus" AS ENUM ('NEW', 'ASSIGNED', 'CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "QueryAssignmentStatus" AS ENUM ('ACTIVE', 'REASSIGNED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('DRAFT', 'SENT', 'UNDER_REVIEW', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('CONFIRMED', 'LAUNCHED', 'PENDING_SCOPE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'LAUNCHED', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'INTERNAL_REVIEW', 'CLIENT_REVIEW', 'REVISION_REQUIRED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PriorityLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ProjectAssignmentRole" AS ENUM ('PROJECT_MANAGER', 'SALES_MANAGER', 'PRIMARY_DEVELOPER', 'SECONDARY_DEVELOPER', 'ADDITIONAL_DEVELOPER', 'SALES_MEMBER');

-- CreateEnum
CREATE TYPE "ScopeChangeStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'DELAYED');

-- CreateEnum
CREATE TYPE "DeliverableStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'APPROVED');

-- CreateEnum
CREATE TYPE "DeliverableReviewType" AS ENUM ('INTERNAL_REVIEW', 'CLIENT_REVIEW');

-- CreateEnum
CREATE TYPE "CommunicationChannel" AS ENUM ('EMAIL', 'WHATSAPP', 'SLACK', 'ZOOM', 'PHONE', 'UPWORK');

-- CreateEnum
CREATE TYPE "CommunicationDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "ProjectUpdateType" AS ENUM ('SALES_UPDATE', 'DEVELOPER_UPDATE');

-- CreateEnum
CREATE TYPE "UpdateVisibility" AS ENUM ('INTERNAL', 'CLIENT_FACING_SUMMARY');

-- CreateEnum
CREATE TYPE "KpiFormulaStatus" AS ENUM ('DRAFT', 'NOT_CONFIGURED', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "KpiResultStatus" AS ENUM ('CALCULATED', 'PUBLISHED', 'INSUFFICIENT_DATA');

-- CreateEnum
CREATE TYPE "ReportingPeriodType" AS ENUM ('MONTHLY', 'QUARTERLY');

-- CreateEnum
CREATE TYPE "ReportingPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "CancellationApprovalStatus" AS ENUM ('PENDING_ADMIN_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ResponsibilityAllocationStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'PROCESSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MonthlyReportStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "NotificationDeliveryChannel" AS ENUM ('IN_APP', 'EMAIL');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "FileEntityType" AS ENUM ('CLIENT', 'CLIENT_QUERY', 'PROPOSAL', 'DEAL', 'PROJECT', 'TASK', 'DELIVERABLE', 'CLIENT_INTERACTION', 'CANCELLATION');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "module" VARCHAR(80) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "designation" VARCHAR(150) NOT NULL,
    "employment_type" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "bio" TEXT,
    "skills" JSONB,
    "joined_at" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "department_id" UUID NOT NULL,
    "service_focus" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_members" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(6),

    CONSTRAINT "team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "company_name" VARCHAR(200) NOT NULL,
    "client_type" "ClientType" NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "industry" VARCHAR(120),
    "website" VARCHAR(255),
    "notes" TEXT,
    "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_contacts" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(50),
    "designation" VARCHAR(120),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_sources" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_queries" (
    "id" UUID NOT NULL,
    "query_code" VARCHAR(32) NOT NULL,
    "client_id" UUID NOT NULL,
    "client_contact_id" UUID,
    "lead_source_id" UUID NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "requirements" TEXT NOT NULL,
    "estimated_budget" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "QueryStatus" NOT NULL DEFAULT 'NEW',
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "qualified_at" TIMESTAMPTZ(6),
    "next_followup_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "client_queries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "query_services" (
    "id" UUID NOT NULL,
    "query_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,

    CONSTRAINT "query_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "query_activities" (
    "id" UUID NOT NULL,
    "query_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "activity_type" VARCHAR(60) NOT NULL,
    "description" TEXT NOT NULL,
    "activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "query_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "query_assignments" (
    "id" UUID NOT NULL,
    "query_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "assignment_status" "QueryAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "query_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposals" (
    "id" UUID NOT NULL,
    "proposal_code" VARCHAR(32) NOT NULL,
    "query_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "scope_summary" TEXT,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "ProposalStatus" NOT NULL DEFAULT 'DRAFT',
    "sent_at" TIMESTAMPTZ(6),
    "accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposal_items" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "scope_description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "proposal_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "deal_code" VARCHAR(32) NOT NULL,
    "query_id" UUID NOT NULL,
    "accepted_proposal_id" UUID NOT NULL,
    "confirmed_budget" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "DealStatus" NOT NULL DEFAULT 'CONFIRMED',
    "confirmed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_services" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "agreed_scope" TEXT NOT NULL,
    "agreed_amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "deal_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "project_code" VARCHAR(32) NOT NULL,
    "client_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "launched_by" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "status" "ProjectStatus" NOT NULL DEFAULT 'LAUNCHED',
    "budget" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "progress_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "launch_date" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "verified_sales_brief_id" UUID,
    "verified_brief_version" INTEGER,
    "sales_brief_verified_by" UUID,
    "sales_brief_verified_at" TIMESTAMPTZ(6),
    "client_approved_at" TIMESTAMPTZ(6),
    "client_approved_by_contact_id" UUID,
    "delivery_confirmed_at" TIMESTAMPTZ(6),
    "delivery_confirmed_by" UUID,
    "delivered_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_services" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "scope_summary" TEXT,

    CONSTRAINT "project_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_assignments" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "assignment_role" "ProjectAssignmentRole" NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "assignment_reason" VARCHAR(255),

    CONSTRAINT "project_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_deadline_history" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_deadline" DATE NOT NULL,
    "new_deadline" DATE NOT NULL,
    "reason" TEXT,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_deadline_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_status_history" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_status" "ProjectStatus" NOT NULL,
    "new_status" "ProjectStatus" NOT NULL,
    "reason" TEXT,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_priority_history" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_priority" "PriorityLevel" NOT NULL,
    "new_priority" "PriorityLevel" NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_priority_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scope_change_requests" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "status" "ScopeChangeStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "change_reason" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),

    CONSTRAINT "scope_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scope_change_items" (
    "id" UUID NOT NULL,
    "change_request_id" UUID NOT NULL,
    "change_type" VARCHAR(80) NOT NULL,
    "old_value" TEXT NOT NULL,
    "proposed_value" TEXT NOT NULL,

    CONSTRAINT "scope_change_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_scope_versions" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "change_request_id" UUID,
    "version_number" INTEGER NOT NULL,
    "approved_by" UUID NOT NULL,
    "effective_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_scope_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_scope_items" (
    "id" UUID NOT NULL,
    "scope_version_id" UUID NOT NULL,
    "item_title" VARCHAR(200) NOT NULL,
    "item_description" TEXT NOT NULL,
    "acceptance_criteria" TEXT,

    CONSTRAINT "project_scope_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "start_date" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'PLANNED',
    "display_order" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_statuses" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "progress_percent" DECIMAL(5,2) NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "task_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "task_code" VARCHAR(32) NOT NULL,
    "project_id" UUID NOT NULL,
    "milestone_id" UUID,
    "scope_item_id" UUID,
    "parent_task_id" UUID,
    "status_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "acceptance_criteria" JSONB,
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "weight" DECIMAL(6,2) NOT NULL DEFAULT 1,
    "deadline" DATE NOT NULL,
    "progress_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_assignments" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "contribution_share" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "task_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_comments" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "comment" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_status_history" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_status_id" UUID NOT NULL,
    "new_status_id" UUID NOT NULL,
    "remarks" TEXT,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(120) NOT NULL,
    "file_size" BIGINT NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_links" (
    "id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "entity_type" "FileEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "purpose" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_interactions" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "query_id" UUID,
    "client_id" UUID NOT NULL,
    "client_contact_id" UUID NOT NULL,
    "handled_by" UUID NOT NULL,
    "channel" "CommunicationChannel" NOT NULL,
    "direction" "CommunicationDirection" NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "summary" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "next_followup_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_updates" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "update_type" "ProjectUpdateType" NOT NULL,
    "visibility" "UpdateVisibility" NOT NULL DEFAULT 'INTERNAL',
    "title" VARCHAR(255) NOT NULL,
    "content" TEXT NOT NULL,
    "update_status" VARCHAR(60),
    "has_blocker" BOOLEAN NOT NULL DEFAULT false,
    "next_followup_at" TIMESTAMPTZ(6),
    "structured_data" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_activities" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_sales_briefs" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "client_requirements" TEXT NOT NULL,
    "agreed_scope" TEXT NOT NULL,
    "agreed_budget" TEXT NOT NULL,
    "client_commitments" TEXT NOT NULL,
    "previous_discussions" TEXT,
    "important_notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_sales_briefs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_handover_notes" (
    "id" UUID NOT NULL,
    "handover_code" VARCHAR(32) NOT NULL,
    "project_id" UUID NOT NULL,
    "outgoing_employee_id" UUID NOT NULL,
    "incoming_employee_id" UUID NOT NULL,
    "related_interaction_id" UUID,
    "last_communication" TEXT NOT NULL,
    "conversation_status" TEXT NOT NULL,
    "latest_requirements" TEXT NOT NULL,
    "pending_actions" TEXT NOT NULL,
    "important_notes" TEXT,
    "next_followup_at" TIMESTAMPTZ(6) NOT NULL,
    "handover_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(6),

    CONSTRAINT "sales_handover_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverables" (
    "id" UUID NOT NULL,
    "deliverable_code" VARCHAR(32) NOT NULL,
    "project_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "submitted_by" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "DeliverableStatus" NOT NULL DEFAULT 'SUBMITTED',
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(6),
    "client_confirmed_at" TIMESTAMPTZ(6),

    CONSTRAINT "deliverables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverable_reviews" (
    "id" UUID NOT NULL,
    "deliverable_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "review_type" "DeliverableReviewType" NOT NULL,
    "decision" "DeliverableStatus" NOT NULL,
    "feedback" TEXT NOT NULL,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverable_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_formula_versions" (
    "id" UUID NOT NULL,
    "version_name" VARCHAR(120) NOT NULL,
    "version_number" INTEGER NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_until" TIMESTAMPTZ(6),
    "status" "KpiFormulaStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "kpi_formula_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_metric_definitions" (
    "id" UUID NOT NULL,
    "formula_version_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "metric_code" VARCHAR(80) NOT NULL,
    "metric_name" VARCHAR(160) NOT NULL,
    "weight" DECIMAL(5,2),
    "calculation_description" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "kpi_metric_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reporting_periods" (
    "id" UUID NOT NULL,
    "period_name" VARCHAR(80) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "period_type" "ReportingPeriodType" NOT NULL DEFAULT 'MONTHLY',
    "status" "ReportingPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reporting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_kpi_results" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "formula_version_id" UUID NOT NULL,
    "final_score" DECIMAL(6,2),
    "result_status" "KpiResultStatus" NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "employee_kpi_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_kpi_metric_results" (
    "id" UUID NOT NULL,
    "kpi_result_id" UUID NOT NULL,
    "metric_definition_id" UUID NOT NULL,
    "raw_value" DECIMAL(12,4),
    "normalized_score" DECIMAL(6,2) NOT NULL,
    "weight_snapshot" DECIMAL(5,2),
    "weighted_score" DECIMAL(6,2),
    "evidence_summary" JSONB,

    CONSTRAINT "employee_kpi_metric_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cancellation_reasons" (
    "id" UUID NOT NULL,
    "reason_code" VARCHAR(60) NOT NULL,
    "reason_name" VARCHAR(160) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cancellation_reasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_cancellations" (
    "id" UUID NOT NULL,
    "cancellation_code" VARCHAR(32) NOT NULL,
    "project_id" UUID NOT NULL,
    "reason_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "approved_by" UUID,
    "cancellation_details" TEXT NOT NULL,
    "original_project_value" DECIMAL(14,2) NOT NULL,
    "approved_refund_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "CancellationApprovalStatus" NOT NULL DEFAULT 'PENDING_ADMIN_APPROVAL',
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_cancellations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "responsibility_allocations" (
    "id" UUID NOT NULL,
    "cancellation_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "reviewed_by" UUID,
    "responsibility_share" DECIMAL(5,2) NOT NULL,
    "justification" TEXT NOT NULL,
    "status" "ResponsibilityAllocationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "responsibility_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "refund_code" VARCHAR(32) NOT NULL,
    "cancellation_id" UUID NOT NULL,
    "processed_by" UUID,
    "refund_amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "refund_percentage" DECIMAL(5,2) NOT NULL,
    "payment_reference" VARCHAR(120),
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_reports" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "generated_by" UUID NOT NULL,
    "published_by" UUID,
    "report_status" "MonthlyReportStatus" NOT NULL DEFAULT 'DRAFT',
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "monthly_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_employee_reports" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kpi_result_id" UUID,
    "final_score" DECIMAL(6,2),
    "result_status" "KpiResultStatus" NOT NULL,
    "performance_summary" JSONB,

    CONSTRAINT "monthly_employee_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_report_metrics" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "metric_code" VARCHAR(80) NOT NULL,
    "dimension_type" VARCHAR(80) NOT NULL,
    "dimension_value" VARCHAR(160) NOT NULL,
    "metric_value" DECIMAL(16,4) NOT NULL,
    "extra_data" JSONB,

    CONSTRAINT "monthly_report_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "project_id" UUID,
    "event_type" VARCHAR(80) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID NOT NULL,
    "action_url" VARCHAR(255),
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "channel" "NotificationDeliveryChannel" NOT NULL,
    "delivery_status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "sent_at" TIMESTAMPTZ(6),
    "failure_reason" TEXT,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_key" ON "user_roles"("user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_token_hash_key" ON "user_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_expires_at_idx" ON "user_sessions"("user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "departments_name_key" ON "departments"("name");

-- CreateIndex
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");

-- CreateIndex
CREATE INDEX "employees_department_id_idx" ON "employees"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "teams_name_key" ON "teams"("name");

-- CreateIndex
CREATE INDEX "teams_department_id_idx" ON "teams"("department_id");

-- CreateIndex
CREATE INDEX "team_members_team_id_employee_id_idx" ON "team_members"("team_id", "employee_id");

-- CreateIndex
CREATE INDEX "clients_status_idx" ON "clients"("status");

-- CreateIndex
CREATE INDEX "client_contacts_client_id_idx" ON "client_contacts"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "lead_sources_name_key" ON "lead_sources"("name");

-- CreateIndex
CREATE UNIQUE INDEX "services_name_key" ON "services"("name");

-- CreateIndex
CREATE UNIQUE INDEX "client_queries_query_code_key" ON "client_queries"("query_code");

-- CreateIndex
CREATE INDEX "client_queries_client_id_idx" ON "client_queries"("client_id");

-- CreateIndex
CREATE INDEX "client_queries_status_received_at_idx" ON "client_queries"("status", "received_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "query_services_query_id_service_id_key" ON "query_services"("query_id", "service_id");

-- CreateIndex
CREATE INDEX "query_activities_query_id_activity_at_idx" ON "query_activities"("query_id", "activity_at" DESC);

-- CreateIndex
CREATE INDEX "query_assignments_query_id_assignment_status_idx" ON "query_assignments"("query_id", "assignment_status");

-- CreateIndex
CREATE INDEX "query_assignments_employee_id_idx" ON "query_assignments"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "proposals_proposal_code_key" ON "proposals"("proposal_code");

-- CreateIndex
CREATE INDEX "proposals_query_id_idx" ON "proposals"("query_id");

-- CreateIndex
CREATE INDEX "proposals_status_idx" ON "proposals"("status");

-- CreateIndex
CREATE INDEX "proposal_items_proposal_id_idx" ON "proposal_items"("proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "deals_deal_code_key" ON "deals"("deal_code");

-- CreateIndex
CREATE UNIQUE INDEX "deals_query_id_key" ON "deals"("query_id");

-- CreateIndex
CREATE UNIQUE INDEX "deals_accepted_proposal_id_key" ON "deals"("accepted_proposal_id");

-- CreateIndex
CREATE INDEX "deals_status_idx" ON "deals"("status");

-- CreateIndex
CREATE UNIQUE INDEX "deal_services_deal_id_service_id_key" ON "deal_services"("deal_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_code_key" ON "projects"("project_code");

-- CreateIndex
CREATE INDEX "projects_client_id_idx" ON "projects"("client_id");

-- CreateIndex
CREATE INDEX "projects_deal_id_idx" ON "projects"("deal_id");

-- CreateIndex
CREATE INDEX "projects_status_deadline_idx" ON "projects"("status", "deadline");

-- CreateIndex
CREATE UNIQUE INDEX "project_services_project_id_service_id_key" ON "project_services"("project_id", "service_id");

-- CreateIndex
CREATE INDEX "project_assignments_project_id_assignment_role_ended_at_idx" ON "project_assignments"("project_id", "assignment_role", "ended_at");

-- CreateIndex
CREATE INDEX "project_assignments_employee_id_ended_at_idx" ON "project_assignments"("employee_id", "ended_at");

-- CreateIndex
CREATE INDEX "project_deadline_history_project_id_changed_at_idx" ON "project_deadline_history"("project_id", "changed_at" DESC);

-- CreateIndex
CREATE INDEX "project_status_history_project_id_changed_at_idx" ON "project_status_history"("project_id", "changed_at" DESC);

-- CreateIndex
CREATE INDEX "project_priority_history_project_id_changed_at_idx" ON "project_priority_history"("project_id", "changed_at" DESC);

-- CreateIndex
CREATE INDEX "scope_change_requests_project_id_status_idx" ON "scope_change_requests"("project_id", "status");

-- CreateIndex
CREATE INDEX "scope_change_items_change_request_id_idx" ON "scope_change_items"("change_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_scope_versions_project_id_version_number_key" ON "project_scope_versions"("project_id", "version_number");

-- CreateIndex
CREATE INDEX "project_scope_items_scope_version_id_idx" ON "project_scope_items"("scope_version_id");

-- CreateIndex
CREATE INDEX "milestones_project_id_display_order_idx" ON "milestones"("project_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "task_statuses_code_key" ON "task_statuses"("code");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_task_code_key" ON "tasks"("task_code");

-- CreateIndex
CREATE INDEX "tasks_project_id_milestone_id_status_id_idx" ON "tasks"("project_id", "milestone_id", "status_id");

-- CreateIndex
CREATE INDEX "tasks_parent_task_id_idx" ON "tasks"("parent_task_id");

-- CreateIndex
CREATE INDEX "tasks_deadline_idx" ON "tasks"("deadline");

-- CreateIndex
CREATE INDEX "task_assignments_task_id_ended_at_idx" ON "task_assignments"("task_id", "ended_at");

-- CreateIndex
CREATE INDEX "task_assignments_employee_id_ended_at_idx" ON "task_assignments"("employee_id", "ended_at");

-- CreateIndex
CREATE INDEX "task_comments_task_id_created_at_idx" ON "task_comments"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "task_status_history_task_id_changed_at_idx" ON "task_status_history"("task_id", "changed_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "files_storage_key_key" ON "files"("storage_key");

-- CreateIndex
CREATE INDEX "file_links_entity_type_entity_id_idx" ON "file_links"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "client_interactions_project_id_occurred_at_idx" ON "client_interactions"("project_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "client_interactions_query_id_occurred_at_idx" ON "client_interactions"("query_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "client_interactions_client_id_idx" ON "client_interactions"("client_id");

-- CreateIndex
CREATE INDEX "project_updates_project_id_update_type_created_at_idx" ON "project_updates"("project_id", "update_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "project_activities_project_id_created_at_idx" ON "project_activities"("project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "project_sales_briefs_project_id_version_number_key" ON "project_sales_briefs"("project_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "sales_handover_notes_handover_code_key" ON "sales_handover_notes"("handover_code");

-- CreateIndex
CREATE INDEX "sales_handover_notes_project_id_handover_at_idx" ON "sales_handover_notes"("project_id", "handover_at" DESC);

-- CreateIndex
CREATE INDEX "sales_handover_notes_incoming_employee_id_acknowledged_at_idx" ON "sales_handover_notes"("incoming_employee_id", "acknowledged_at");

-- CreateIndex
CREATE UNIQUE INDEX "deliverables_deliverable_code_key" ON "deliverables"("deliverable_code");

-- CreateIndex
CREATE INDEX "deliverables_project_id_status_idx" ON "deliverables"("project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "deliverables_task_id_version_number_key" ON "deliverables"("task_id", "version_number");

-- CreateIndex
CREATE INDEX "deliverable_reviews_deliverable_id_reviewed_at_idx" ON "deliverable_reviews"("deliverable_id", "reviewed_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "kpi_formula_versions_version_name_version_number_key" ON "kpi_formula_versions"("version_name", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_metric_definitions_formula_version_id_role_id_metric_co_key" ON "kpi_metric_definitions"("formula_version_id", "role_id", "metric_code");

-- CreateIndex
CREATE UNIQUE INDEX "reporting_periods_period_name_key" ON "reporting_periods"("period_name");

-- CreateIndex
CREATE UNIQUE INDEX "employee_kpi_results_employee_id_role_id_period_id_formula__key" ON "employee_kpi_results"("employee_id", "role_id", "period_id", "formula_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "employee_kpi_metric_results_kpi_result_id_metric_definition_key" ON "employee_kpi_metric_results"("kpi_result_id", "metric_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "cancellation_reasons_reason_code_key" ON "cancellation_reasons"("reason_code");

-- CreateIndex
CREATE UNIQUE INDEX "project_cancellations_cancellation_code_key" ON "project_cancellations"("cancellation_code");

-- CreateIndex
CREATE INDEX "project_cancellations_project_id_idx" ON "project_cancellations"("project_id");

-- CreateIndex
CREATE INDEX "project_cancellations_status_idx" ON "project_cancellations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "responsibility_allocations_cancellation_id_employee_id_key" ON "responsibility_allocations"("cancellation_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_refund_code_key" ON "refunds"("refund_code");

-- CreateIndex
CREATE INDEX "refunds_cancellation_id_idx" ON "refunds"("cancellation_id");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_reports_period_id_version_number_key" ON "monthly_reports"("period_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_employee_reports_report_id_employee_id_key" ON "monthly_employee_reports"("report_id", "employee_id");

-- CreateIndex
CREATE INDEX "monthly_report_metrics_report_id_metric_code_idx" ON "monthly_report_metrics"("report_id", "metric_code");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notification_deliveries_notification_id_idx" ON "notification_deliveries"("notification_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_client_contact_id_fkey" FOREIGN KEY ("client_contact_id") REFERENCES "client_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_lead_source_id_fkey" FOREIGN KEY ("lead_source_id") REFERENCES "lead_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_services" ADD CONSTRAINT "query_services_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_services" ADD CONSTRAINT "query_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_activities" ADD CONSTRAINT "query_activities_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_activities" ADD CONSTRAINT "query_activities_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_assignments" ADD CONSTRAINT "query_assignments_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_assignments" ADD CONSTRAINT "query_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "query_assignments" ADD CONSTRAINT "query_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "proposal_items_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "proposal_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_accepted_proposal_id_fkey" FOREIGN KEY ("accepted_proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_services" ADD CONSTRAINT "deal_services_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_services" ADD CONSTRAINT "deal_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_launched_by_fkey" FOREIGN KEY ("launched_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_verified_sales_brief_id_fkey" FOREIGN KEY ("verified_sales_brief_id") REFERENCES "project_sales_briefs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_sales_brief_verified_by_fkey" FOREIGN KEY ("sales_brief_verified_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_client_approved_by_contact_id_fkey" FOREIGN KEY ("client_approved_by_contact_id") REFERENCES "client_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_delivery_confirmed_by_fkey" FOREIGN KEY ("delivery_confirmed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_services" ADD CONSTRAINT "project_services_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_services" ADD CONSTRAINT "project_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_deadline_history" ADD CONSTRAINT "project_deadline_history_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_deadline_history" ADD CONSTRAINT "project_deadline_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_status_history" ADD CONSTRAINT "project_status_history_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_status_history" ADD CONSTRAINT "project_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_priority_history" ADD CONSTRAINT "project_priority_history_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_priority_history" ADD CONSTRAINT "project_priority_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_change_requests" ADD CONSTRAINT "scope_change_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_change_requests" ADD CONSTRAINT "scope_change_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_change_requests" ADD CONSTRAINT "scope_change_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scope_change_items" ADD CONSTRAINT "scope_change_items_change_request_id_fkey" FOREIGN KEY ("change_request_id") REFERENCES "scope_change_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_versions" ADD CONSTRAINT "project_scope_versions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_versions" ADD CONSTRAINT "project_scope_versions_change_request_id_fkey" FOREIGN KEY ("change_request_id") REFERENCES "scope_change_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_versions" ADD CONSTRAINT "project_scope_versions_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "project_scope_items_scope_version_id_fkey" FOREIGN KEY ("scope_version_id") REFERENCES "project_scope_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_scope_item_id_fkey" FOREIGN KEY ("scope_item_id") REFERENCES "project_scope_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_task_id_fkey" FOREIGN KEY ("parent_task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "task_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "task_status_history_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "task_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "task_status_history_old_status_id_fkey" FOREIGN KEY ("old_status_id") REFERENCES "task_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "task_status_history_new_status_id_fkey" FOREIGN KEY ("new_status_id") REFERENCES "task_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_links" ADD CONSTRAINT "file_links_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_query_id_fkey" FOREIGN KEY ("query_id") REFERENCES "client_queries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_client_contact_id_fkey" FOREIGN KEY ("client_contact_id") REFERENCES "client_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_handled_by_fkey" FOREIGN KEY ("handled_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_sales_briefs" ADD CONSTRAINT "project_sales_briefs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_sales_briefs" ADD CONSTRAINT "project_sales_briefs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_outgoing_employee_id_fkey" FOREIGN KEY ("outgoing_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_incoming_employee_id_fkey" FOREIGN KEY ("incoming_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_notes" ADD CONSTRAINT "sales_handover_notes_related_interaction_id_fkey" FOREIGN KEY ("related_interaction_id") REFERENCES "client_interactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_reviews" ADD CONSTRAINT "deliverable_reviews_deliverable_id_fkey" FOREIGN KEY ("deliverable_id") REFERENCES "deliverables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_reviews" ADD CONSTRAINT "deliverable_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_metric_definitions" ADD CONSTRAINT "kpi_metric_definitions_formula_version_id_fkey" FOREIGN KEY ("formula_version_id") REFERENCES "kpi_formula_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_metric_definitions" ADD CONSTRAINT "kpi_metric_definitions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_results" ADD CONSTRAINT "employee_kpi_results_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_results" ADD CONSTRAINT "employee_kpi_results_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_results" ADD CONSTRAINT "employee_kpi_results_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_results" ADD CONSTRAINT "employee_kpi_results_formula_version_id_fkey" FOREIGN KEY ("formula_version_id") REFERENCES "kpi_formula_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_metric_results" ADD CONSTRAINT "employee_kpi_metric_results_kpi_result_id_fkey" FOREIGN KEY ("kpi_result_id") REFERENCES "employee_kpi_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpi_metric_results" ADD CONSTRAINT "employee_kpi_metric_results_metric_definition_id_fkey" FOREIGN KEY ("metric_definition_id") REFERENCES "kpi_metric_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_cancellations" ADD CONSTRAINT "project_cancellations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_cancellations" ADD CONSTRAINT "project_cancellations_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "cancellation_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_cancellations" ADD CONSTRAINT "project_cancellations_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_cancellations" ADD CONSTRAINT "project_cancellations_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "responsibility_allocations" ADD CONSTRAINT "responsibility_allocations_cancellation_id_fkey" FOREIGN KEY ("cancellation_id") REFERENCES "project_cancellations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "responsibility_allocations" ADD CONSTRAINT "responsibility_allocations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "responsibility_allocations" ADD CONSTRAINT "responsibility_allocations_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_cancellation_id_fkey" FOREIGN KEY ("cancellation_id") REFERENCES "project_cancellations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_processed_by_fkey" FOREIGN KEY ("processed_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_reports" ADD CONSTRAINT "monthly_reports_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_reports" ADD CONSTRAINT "monthly_reports_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_reports" ADD CONSTRAINT "monthly_reports_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_employee_reports" ADD CONSTRAINT "monthly_employee_reports_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "monthly_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_employee_reports" ADD CONSTRAINT "monthly_employee_reports_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_employee_reports" ADD CONSTRAINT "monthly_employee_reports_kpi_result_id_fkey" FOREIGN KEY ("kpi_result_id") REFERENCES "employee_kpi_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_report_metrics" ADD CONSTRAINT "monthly_report_metrics_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "monthly_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- CUSTOM POSTGRESQL PARTIAL UNIQUE INDEXES, CHECK CONSTRAINTS & TRIGGERS
-- ============================================================================

-- 1. Partial Unique Indexes (preserving assignment & entity history)
CREATE UNIQUE INDEX "project_assignments_one_active_singleton_idx"
ON "project_assignments" ("project_id", "assignment_role")
WHERE "ended_at" IS NULL
  AND "assignment_role" IN (
    'PROJECT_MANAGER',
    'SALES_MANAGER',
    'PRIMARY_DEVELOPER',
    'SECONDARY_DEVELOPER',
    'SALES_MEMBER'
  );

CREATE UNIQUE INDEX "project_assignments_active_member_role_idx"
ON "project_assignments" ("project_id", "employee_id", "assignment_role")
WHERE "ended_at" IS NULL;

CREATE UNIQUE INDEX "query_assignments_one_active_idx"
ON "query_assignments" ("query_id")
WHERE "ended_at" IS NULL AND "assignment_status" = 'ACTIVE';

CREATE UNIQUE INDEX "task_assignments_active_idx"
ON "task_assignments" ("task_id", "employee_id")
WHERE "ended_at" IS NULL;

CREATE UNIQUE INDEX "team_members_active_idx"
ON "team_members" ("team_id", "employee_id")
WHERE "left_at" IS NULL;

CREATE UNIQUE INDEX "client_contacts_one_primary_idx"
ON "client_contacts" ("client_id")
WHERE "is_primary" = true;

CREATE UNIQUE INDEX "projects_active_deal_idx"
ON "projects" ("deal_id")
WHERE "status" <> 'CANCELLED';

CREATE UNIQUE INDEX "project_cancellations_active_idx"
ON "project_cancellations" ("project_id")
WHERE "status" <> 'REJECTED';

-- 2. Row-level CHECK constraints
ALTER TABLE "projects"
ADD CONSTRAINT "projects_budget_progress_dates_chk"
CHECK (
  "budget" >= 0
  AND "progress_percent" >= 0
  AND "progress_percent" <= 100
  AND "deadline" >= "launch_date"
);

ALTER TABLE "deals"
ADD CONSTRAINT "deals_budget_non_negative_chk"
CHECK ("confirmed_budget" >= 0);

ALTER TABLE "proposals"
ADD CONSTRAINT "proposals_amount_non_negative_chk"
CHECK ("total_amount" >= 0);

ALTER TABLE "client_queries"
ADD CONSTRAINT "client_queries_budget_non_negative_chk"
CHECK ("estimated_budget" >= 0);

ALTER TABLE "milestones"
ADD CONSTRAINT "milestones_dates_chk"
CHECK ("deadline" >= "start_date");

ALTER TABLE "tasks"
ADD CONSTRAINT "tasks_weight_progress_parent_chk"
CHECK (
  "weight" > 0
  AND "progress_percent" >= 0
  AND "progress_percent" <= 100
  AND ("parent_task_id" IS NULL OR "parent_task_id" <> "id")
);

ALTER TABLE "task_assignments"
ADD CONSTRAINT "task_assignments_share_chk"
CHECK ("contribution_share" > 0 AND "contribution_share" <= 100);

ALTER TABLE "responsibility_allocations"
ADD CONSTRAINT "responsibility_allocations_share_chk"
CHECK ("responsibility_share" > 0 AND "responsibility_share" <= 100);

ALTER TABLE "project_cancellations"
ADD CONSTRAINT "project_cancellations_values_chk"
CHECK (
  "original_project_value" >= 0
  AND "approved_refund_amount" >= 0
  AND "approved_refund_amount" <= "original_project_value"
);

ALTER TABLE "refunds"
ADD CONSTRAINT "refunds_amount_percentage_chk"
CHECK (
  "refund_amount" > 0
  AND "refund_percentage" >= 0
  AND "refund_percentage" <= 100
);

ALTER TABLE "client_interactions"
ADD CONSTRAINT "client_interactions_parent_chk"
CHECK ("project_id" IS NOT NULL OR "query_id" IS NOT NULL);

ALTER TABLE "kpi_metric_definitions"
ADD CONSTRAINT "kpi_metric_definitions_weight_chk"
CHECK ("weight" IS NULL OR ("weight" >= 0 AND "weight" <= 100));

ALTER TABLE "reporting_periods"
ADD CONSTRAINT "reporting_periods_dates_chk"
CHECK ("end_date" >= "start_date");

-- 3. Trigger: Sales Brief Version Verification & Automatic Invalidation (Refinement A)
CREATE OR REPLACE FUNCTION "fn_validate_project_sales_brief"()
RETURNS TRIGGER AS $$
DECLARE
  v_brief_project_id UUID;
  v_brief_version INT;
BEGIN
  IF NEW."verified_sales_brief_id" IS NOT NULL THEN
    SELECT "project_id", "version_number"
    INTO v_brief_project_id, v_brief_version
    FROM "project_sales_briefs"
    WHERE "id" = NEW."verified_sales_brief_id";

    IF v_brief_project_id IS NULL OR v_brief_project_id <> NEW."id" THEN
      RAISE EXCEPTION 'Verified Sales Brief (%) must belong to Project (%).',
        NEW."verified_sales_brief_id", NEW."id";
    END IF;

    IF NEW."sales_brief_verified_by" IS NULL OR NEW."sales_brief_verified_at" IS NULL THEN
      RAISE EXCEPTION 'Sales Brief verification requires sales_brief_verified_by and sales_brief_verified_at.';
    END IF;

    NEW."verified_brief_version" := v_brief_version;
  ELSE
    NEW."verified_brief_version" := NULL;
    NEW."sales_brief_verified_by" := NULL;
    NEW."sales_brief_verified_at" := NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_validate_project_sales_brief"
BEFORE INSERT OR UPDATE OF "verified_sales_brief_id", "sales_brief_verified_by", "sales_brief_verified_at"
ON "projects"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_project_sales_brief"();

CREATE OR REPLACE FUNCTION "fn_invalidate_stale_sales_brief"()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE "projects"
  SET
    "verified_sales_brief_id" = NULL,
    "verified_brief_version" = NULL,
    "sales_brief_verified_by" = NULL,
    "sales_brief_verified_at" = NULL
  WHERE "id" = NEW."project_id"
    AND "verified_brief_version" IS NOT NULL
    AND "verified_brief_version" < NEW."version_number";

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_invalidate_stale_sales_brief"
AFTER INSERT ON "project_sales_briefs"
FOR EACH ROW
EXECUTE FUNCTION "fn_invalidate_stale_sales_brief"();

-- 4. Trigger: Cancellation Responsibility Allocation Must Total 100% Before Approval (Refinement E)
CREATE OR REPLACE FUNCTION "fn_validate_cancellation_approval"()
RETURNS TRIGGER AS $$
DECLARE
  v_total_share NUMERIC(7, 2);
BEGIN
  IF NEW."status" = 'APPROVED' THEN
    IF NEW."approved_by" IS NULL THEN
      RAISE EXCEPTION 'Cancellation approval requires approved_by (Admin / CEO).';
    END IF;

    PERFORM 1 FROM "project_cancellations" WHERE "id" = NEW."id" FOR UPDATE;

    SELECT COALESCE(SUM("responsibility_share"), 0)
    INTO v_total_share
    FROM "responsibility_allocations"
    WHERE "cancellation_id" = NEW."id";

    IF v_total_share <> 100.00 THEN
      RAISE EXCEPTION 'Cancellation responsibility allocations must total exactly 100.00%% before approval (found: % %%).',
        v_total_share;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_validate_cancellation_approval"
BEFORE UPDATE OF "status" ON "project_cancellations"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_cancellation_approval"();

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

  IF v_status = 'APPROVED' THEN
    RAISE EXCEPTION 'Cannot modify responsibility allocations after cancellation is APPROVED.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_lock_approved_responsibility_allocations"
BEFORE INSERT OR UPDATE OR DELETE ON "responsibility_allocations"
FOR EACH ROW
EXECUTE FUNCTION "fn_lock_approved_responsibility_allocations"();

-- 5. Trigger: Cumulative Refund Transactions Cannot Exceed Approved Refund Amount (Refinement F)
CREATE OR REPLACE FUNCTION "fn_validate_cumulative_refunds"()
RETURNS TRIGGER AS $$
DECLARE
  v_approved_refund NUMERIC(14, 2);
  v_original_value NUMERIC(14, 2);
  v_existing_total NUMERIC(14, 2);
BEGIN
  IF NEW."status" <> 'REJECTED' THEN
    SELECT "approved_refund_amount", "original_project_value"
    INTO v_approved_refund, v_original_value
    FROM "project_cancellations"
    WHERE "id" = NEW."cancellation_id"
    FOR UPDATE;

    SELECT COALESCE(SUM("refund_amount"), 0)
    INTO v_existing_total
    FROM "refunds"
    WHERE "cancellation_id" = NEW."cancellation_id"
      AND "status" <> 'REJECTED'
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

CREATE TRIGGER "trg_validate_cumulative_refunds"
BEFORE INSERT OR UPDATE OF "refund_amount", "status", "cancellation_id" ON "refunds"
FOR EACH ROW
EXECUTE FUNCTION "fn_validate_cumulative_refunds"();
