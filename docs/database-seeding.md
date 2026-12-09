# Database Seeding Guide

Seeding is configured in `prisma.config.ts` (`seed: "tsx prisma/seed.ts"`) and implemented idempotently in `prisma/seed.ts` using `upsert` and `createMany({ skipDuplicates: true })`.

## Seeded Reference Data (Always Idempotent)

1. **Roles (`roles`):** `ADMIN_CEO`, `PROJECT_ASSIGNER`, `PROJECT_MANAGER`, `SALES_MANAGER`, `SALES_MEMBER`, `DEVELOPER` (no `DEVELOPER_MANAGER` role).
2. **Permissions (`permissions`, `role_permissions`):** Granular module/action mappings enforcing separation of launch, PM developer assignment, SM sales assignment, handover, and cancellation approval duties.
3. **Departments (`departments`):** `Executive`, `Project Delivery`, `Sales & Growth`, `Engineering`.
4. **Lookups:** `services`, `lead_sources`, `task_statuses`, `cancellation_reasons`.
5. **KPI Formulas:**
   - `DEVELOPER` KPI Formula v1 (`ACTIVE`): `40%` Approved Deliverable Completion, `25%` On-time Task Completion, `20%` Revision / Rework Score, `15%` Responsibility-based Cancellation Impact.
   - `PROJECT_MANAGER`, `SALES_MANAGER`, `SALES_MEMBER` formulas seeded as `NOT_CONFIGURED` (`weight = NULL`).

## Optional Demo Dataset

Demo employee/user records are **disabled by default** and never contain hardcoded live passwords. To seed local demo records for testing:

```powershell
$env:SEED_DEMO_DATA="true"; npm run db:seed
```

## Standard Seed Command

```bash
npm run db:seed
```

Running `npm run db:seed` multiple times produces the exact same database state without duplicates or errors.
