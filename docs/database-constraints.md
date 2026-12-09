# Database Constraints & PostgreSQL Invariants

Because Prisma Schema Language (PSL) cannot natively express PostgreSQL partial unique indexes (`WHERE ...`), row-level `CHECK` constraints, or cross-row transactional triggers, these invariants are enforced directly in SQL inside `prisma/migrations/20261209092611_init_pms_foundation/migration.sql`.

## 1. Partial Unique Indexes (Active Records Only)

| Index Name | Table | Scope / Condition | Business Rule Enforced |
|---|---|---|---|
| `project_assignments_one_active_singleton_idx` | `project_assignments` | `(project_id, assignment_role) WHERE ended_at IS NULL AND assignment_role IN (...)` | At most 1 active `PROJECT_MANAGER`, `SALES_MANAGER`, `PRIMARY_DEVELOPER`, `SECONDARY_DEVELOPER`, and `SALES_MEMBER` per project; allows multiple `ADDITIONAL_DEVELOPER` rows and preserves history (`ended_at IS NOT NULL`). |
| `project_assignments_active_member_role_idx` | `project_assignments` | `(project_id, employee_id, assignment_role) WHERE ended_at IS NULL` | Prevents duplicate active assignment of the same employee in the same role on a project. |
| `query_assignments_one_active_idx` | `query_assignments` | `(query_id) WHERE ended_at IS NULL AND assignment_status = 'ACTIVE'` | At most one active sales assignee per client query while keeping assignment history. |
| `task_assignments_active_idx` | `task_assignments` | `(task_id, employee_id) WHERE ended_at IS NULL` | Prevents duplicate active contributor rows per task. |
| `team_members_active_idx` | `team_members` | `(team_id, employee_id) WHERE left_at IS NULL` | Prevents duplicate active memberships in the same organizational team. |
| `client_contacts_one_primary_idx` | `client_contacts` | `(client_id) WHERE is_primary = true` | At most one primary contact per client. |
| `projects_active_deal_idx` | `projects` | `(deal_id) WHERE status <> 'CANCELLED'` | One active (non-cancelled) project per confirmed deal. |
| `project_cancellations_active_idx` | `project_cancellations` | `(project_id) WHERE status <> 'REJECTED'` | At most one pending/approved cancellation record per project. |

## 2. Row-Level `CHECK` Constraints

- `projects_budget_progress_dates_chk`: `budget >= 0`, `0 <= progress_percent <= 100`, `deadline >= launch_date`.
- `deals_budget_non_negative_chk`, `proposals_amount_non_negative_chk`, `client_queries_budget_non_negative_chk`: Money totals `>= 0`.
- `milestones_dates_chk`, `reporting_periods_dates_chk`: `end/deadline >= start_date`.
- `tasks_weight_progress_parent_chk`: `weight > 0`, `0 <= progress_percent <= 100`, `parent_task_id IS NULL OR parent_task_id <> id`.
- `task_assignments_share_chk`: `0 < contribution_share <= 100`.
- `responsibility_allocations_share_chk`: `0 < responsibility_share <= 100`.
- `project_cancellations_values_chk`: `original_project_value >= 0` and `0 <= approved_refund_amount <= original_project_value`.
- `refunds_amount_percentage_chk`: `refund_amount > 0` and `0 <= refund_percentage <= 100`.
- `client_interactions_parent_chk`: `project_id IS NOT NULL OR query_id IS NOT NULL`.
- `kpi_metric_definitions_weight_chk`: `weight IS NULL OR (0 <= weight <= 100)`.

## 3. PostgreSQL Trigger Invariants (Cross-Row & Concurrency-Safe)

1. **`trg_validate_project_sales_brief` & `trg_invalidate_stale_sales_brief`:**
   - Guarantees `projects.verified_sales_brief_id` belongs to the same project, captures `verified_brief_version`, and requires `sales_brief_verified_by` and `sales_brief_verified_at`.
   - Automatically clears verification fields whenever a newer `project_sales_briefs` version is inserted.
2. **`trg_validate_cancellation_approval` & `trg_lock_approved_responsibility_allocations`:**
   - Acquires `FOR UPDATE` row lock on `project_cancellations` when transitioning `status` to `'APPROVED'`, requires `approved_by`, and enforces `SUM(responsibility_share) = 100.00`.
   - Prevents inserting, updating, or deleting `responsibility_allocations` rows after parent cancellation is `'APPROVED'`.
3. **`trg_validate_cumulative_refunds`:**
   - Acquires `FOR UPDATE` row lock on parent `project_cancellations` before inserting or updating non-rejected `refunds`, verifying cumulative refund transactions never exceed `approved_refund_amount` or `original_project_value`.
