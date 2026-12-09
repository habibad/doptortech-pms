# Database Architecture — DoptorTech PMS

## Overview

DoptorTech PMS uses **PostgreSQL** with **Prisma ORM 7 (`7.10.1`)** and the native **`@prisma/adapter-pg`** driver adapter (`pg.Pool`). The schema implements 62 relational models covering all 25 agency operational domains derived from the approved ER diagrams and workflow rules.

## Prisma ORM 7 Architecture

- **Generator (`prisma/schema.prisma`):** `provider = "prisma-client"` outputting generated TypeScript code to `src/generated/prisma/`.
- **Connection Configuration (`prisma.config.ts`):** Manages `schema`, `migrations.path`, `migrations.seed` (`tsx prisma/seed.ts`), and `datasource.url` via `env("DATABASE_URL")`.
- **Runtime Client (`src/server/database/prisma-client.ts` & `src/lib/prisma.ts`):** Uses `PrismaPg` over `pg.Pool` with global singleton reuse in development and `server-only` import protection for Next.js App Router modules.

## Key Architectural Refinements

### 1. Sales Brief Version Verification
- `project_sales_briefs` stores immutable versioned briefs (`UNIQUE(project_id, version_number)`).
- `projects` references the exact verified brief (`verified_sales_brief_id`, `verified_brief_version`, `sales_brief_verified_by`, `sales_brief_verified_at`).
- A PostgreSQL trigger automatically invalidates prior verification whenever a newer `project_sales_briefs` version is inserted.

### 2. Leaf-Level Weighted Task Progress
- `tasks` supports optional subtasks via `parent_task_id` (`CHECK (parent_task_id IS NULL OR parent_task_id <> id)`).
- Weighted project progress (`projects.progress_percent`) is computed strictly from **leaf-level tasks** (tasks with no children) so parent and child tasks are never double-counted.
- Task completion does **not** automatically mark a project `DELIVERED`; `projects.client_approved_at` and `projects.delivery_confirmed_at` / `delivery_confirmed_by` remain separate fields.

### 3. Task Contribution Share vs. Project Assignment Roles
- `project_assignments` governs authority & project roles (`PROJECT_MANAGER`, `SALES_MANAGER`, `PRIMARY_DEVELOPER`, `SECONDARY_DEVELOPER`, `ADDITIONAL_DEVELOPER`, `SALES_MEMBER`) while preserving historical rows (`ended_at`).
- `task_assignments.contribution_share` (`0 < share <= 100`) tracks analytical contributor effort on individual tasks independently from project roles.

### 4. KPI Formula Versioning
- `DEVELOPER` KPI Formula v1 is seeded as `ACTIVE` with locked weights summing to 100%:
  - Approved Deliverable Completion: `40%`
  - On-time Task Completion: `25%`
  - Revision / Rework Score: `20%`
  - Responsibility-based Cancellation Impact: `15%`
- `PROJECT_MANAGER`, `SALES_MANAGER`, and `SALES_MEMBER` formulas are seeded as `NOT_CONFIGURED` (`weight = NULL`) so final scores cannot be published from unapproved formulas.
- No `DEVELOPER_MANAGER` role or `QA Pass Rate` metric exists.

### 5. Historical & Financial Data Preservation
- Financial (`deals`, `project_cancellations`, `responsibility_allocations`, `refunds`), assignment, status history, activity, handover, and `audit_logs` foreign keys use `ON DELETE RESTRICT` to prevent accidental cascading deletions.
