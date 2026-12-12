# DoptorTech Agency PMS — CRM & Sales Pipeline Architecture (Phase 2.4 Stage A)

## 1. Overview & Database Models

Phase 2.4 Stage A transitions the CRM and Sales Pipeline from static mock data to PostgreSQL via Prisma ORM 7.10.1 (`@prisma/adapter-pg`), enforcing DB-backed RBAC, server-validated lifecycle rules, immutable commercial history, and security audit logging.

### Reused Models
- `Client`, `ClientContact` (enforces max 1 primary contact via `client_contacts_one_primary_idx`)
- `LeadSource`, `Service` (dynamically queried; seeded via `prisma/seed.ts` including `Inbound Web`, `Website`, `Clutch`, `Referral`, `LinkedIn`, `Upwork`, `Fiverr`, `Direct B2B`)
- `ClientQuery` (`query_code`, `client_id`, `client_contact_id`, `lead_source_id`, `estimated_budget >= 0`, `status`, `qualified_at`, `next_followup_at`)
- `QueryService`, `QueryActivity`, `QueryAssignment` (`query_assignments_one_active_idx` enforcing 1 active assignee per query)
- `Proposal`, `ProposalItem`
- `Deal`, `DealService` (`query_id @unique` preventing duplicate conversions)
- `ClientInteraction`, `Notification`, `NotificationDelivery`, `AuditLog`

### Migration: `20261212163500_add_crm_sales_pipeline_fields`
- Added `QueryStatus.UNQUALIFIED` and `DealStatus.LOST` enum values.
- Added `Proposal.versionNumber`, `Proposal.validUntil`, `Proposal.notes`, `@@unique([queryId, versionNumber])`, and `CHECK ("version_number" >= 1)`.
- Created `QueryNegotiation` (`query_negotiations`) tracking historical `previous_amount`, `revised_amount`, `scope_notes`, `discussion_summary`, and `agreed_terms`.
- Extended `Deal` with nullable `acceptedProposalId` (`CHECK ("status" <> 'CONFIRMED' OR "accepted_proposal_id" IS NOT NULL)`), `notes`, `lossReason`, and `lostAt`.
- Added partial functional unique index `clients_active_company_country_uniq` on `(LOWER(TRIM("company_name")), LOWER(TRIM("country"))) WHERE "status" <> 'INACTIVE'` to prevent duplicate active clients.

---

## 2. Role, Permission & Resource Policy Matrix

Uses strictly the existing 19 seeded permissions and 6 canonical roles (zero blanket `ADMIN_CEO` bypass):

| Capability | Permission Required | Resource Policy |
| :--- | :--- | :--- |
| View Clients | `projects:read_all` OR `queries:read` | `DEVELOPER` denied (`403`) |
| Create / Update Client & Contacts | `queries:create` | `PROJECT_ASSIGNER`, `PROJECT_MANAGER`, `DEVELOPER` denied (`403`) |
| View Queries, Proposals, Negotiations, Deals, Activities | `queries:read` | `DEVELOPER`, `PROJECT_MANAGER` denied (`403`) |
| Create Query | `queries:create` | Active employee profile required |
| Assign / Reassign Sales Member | `queries:assign` | `assertCanAssignQuerySales`; target must hold active `SALES_MEMBER` / `SALES_MANAGER` / `ADMIN_CEO` role |
| Update Query / Status / Proposals / Negotiations / Deal Conversion / Sales Interaction | `queries:create` + ownership | `assertCanMutateQuery`: `SALES_MEMBER` cannot mutate queries assigned to another Sales Member (IDOR protection) |

---

## 3. Server-Validated Lifecycles

- **Query Status (`crm-lifecycle.ts`)**: `NEW`, `ASSIGNED`, `CONTACTED`, `QUALIFIED`, `UNQUALIFIED`, `PROPOSAL_SENT`, `NEGOTIATION`, `WON`, `LOST`.
- **Proposal Status**: `DRAFT` → `SENT` | `DECLINED`; `SENT` → `UNDER_REVIEW` | `ACCEPTED` | `DECLINED`; `UNDER_REVIEW` → `ACCEPTED` | `DECLINED`. Content/line-item edits are blocked once a proposal leaves `DRAFT`.
- **Deal Conversion**: Enforces unique `query_id` conversion; `CONFIRMED` deals mark the accepted proposal `ACCEPTED`, query `WON`, and promote `PROSPECT` client → `ACTIVE`. Only `CONFIRMED` deals display Project Launch actions (reserved for Phase 2.4 Stage B).
