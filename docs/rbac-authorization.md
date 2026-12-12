# RBAC Authorization Architecture — DoptorTech Agency PMS (Phase 2.3 — Stage B)

## Overview

Authorization in DoptorTech PMS is strictly database-driven and resolved on the server from PostgreSQL (`roles`, `permissions`, `role_permissions`, `user_roles`) for every authenticated request.

- **Canonical Roles (Strictly 6):** `ADMIN_CEO`, `PROJECT_ASSIGNER`, `PROJECT_MANAGER`, `SALES_MANAGER`, `SALES_MEMBER`, `DEVELOPER` (`CANONICAL_ROLES` in `src/modules/auth/constants/rbac.constants.ts`).
- **Prohibited Concepts:** No `DEVELOPER_MANAGER` role, no seventh role, no Client Portal login role, and no HR/attendance/payroll modules.
- **No Blanket Role Bypass:** `hasPermission()` evaluates the actor's actual database-resolved permissions (`role_permissions`) for all roles, including `ADMIN_CEO`.

---

## Seeded 19-Permission Source of Truth (`prisma/seed.ts`)

| Role | Seeded DB Permissions | Resource Scope |
|---|---|---|
| `ADMIN_CEO` | All 19 seeded permissions | System-wide (never bypasses explicit missing permissions) |
| `PROJECT_ASSIGNER` | `queries:read`, `projects:launch`, `projects:read_all`, `projects:assign_managers` | Launches confirmed deals; assigns PM & SM; **cannot assign developers** |
| `PROJECT_MANAGER` | `projects:read_all`, `projects:assign_developers`, `projects:confirm_delivery`, `tasks:manage`, `deliverables:review` | Active PM on project assigns Primary/Secondary/Additional Developers |
| `SALES_MANAGER` | `queries:create`, `queries:read`, `queries:assign`, `projects:read_all`, `projects:assign_sales_member`, `projects:verify_sales_brief`, `handovers:submit` | Active SM on project assigns Sales Member & verifies Sales Briefs |
| `SALES_MEMBER` | `queries:create`, `queries:read`, `projects:read_all`, `handovers:submit` | Views all agency projects (`projects:read_all`); no assignment authority |
| `DEVELOPER` | `deliverables:submit` | Scoped strictly to assigned `ProjectAssignment` / `TaskAssignment` records |

---

## Core Server Authorization Modules

- [permissions.ts](file:///e:/doptortech-pms/src/server/security/permissions.ts) — Canonical role/permission types and `AuthorizationContext` contract.
- [authorization.ts](file:///e:/doptortech-pms/src/server/security/authorization.ts) — Live PostgreSQL resolver `resolveAuthorizationContext()`, request boundary `requireAuthenticatedUser()`, predicates (`hasPermission`, `hasAnyPermission`, `hasAllPermissions`, `hasRole`), enforcing guards (`requirePermission`, `requireAnyPermission`, `requireAllPermissions`, `requireRole`, `authorizePermission`), and `recordAuthorizationDenied()` (`RBAC_ACCESS_DENIED`).
- [policies.ts](file:///e:/doptortech-pms/src/server/security/policies.ts) — Approved business authority & resource-level guards (`assertCanLaunchProject`, `assertCanAssignManagers`, `assertCanAssignDevelopers`, `assertCanAssignSalesMember`, `assertCanVerifySalesBrief`, `assertCanAccessProject`, `assertCanAccessTask`, `assertCanSubmitDeliverable`, `assertCanRevokeSession`).

### Fail-Closed Rules
- Inactive `User` (`is_active = false`) or inactive `Employee` (`is_active = false`) throws `401 UnauthorizedError`.
- Accounts without any canonical `RoleCode` row throw `403 ForbiddenError`.
- Empty permission or role requirement arrays return `false` / reject `403`.
- Database lookup failures throw without falling back to cached or default grants.

---

## Frontend Integration & Role Preview Boundary

- [auth-session-provider.tsx](file:///e:/doptortech-pms/src/components/providers/auth-session-provider.tsx) supplies live server-resolved roles and permissions to client hooks (`useAuthorization()`).
- [require-permission-guard.tsx](file:///e:/doptortech-pms/src/components/auth/require-permission-guard.tsx) protects restricted App Router modules (`/audit-logs`, `/settings/*`, `/projects`, `/projects/launches`, `/handovers`, `/refunds`, `/sales/*`, `/cancellations/*`, `/reports/*`, `/teams`, `/members`, `/assignments`) on the server behind `<Suspense>`, rendering [access-denied-view.tsx](file:///e:/doptortech-pms/src/components/feedback/access-denied-view.tsx) (`403`) when denied.
- [use-effective-capabilities.ts](file:///e:/doptortech-pms/src/hooks/use-effective-capabilities.ts) intersects real PostgreSQL permissions with Role Preview (`useRolePreview()`), guaranteeing Role Preview can only narrow UI inspection for demonstration and can never elevate access or bypass server enforcement.

---

## Deferred / Outstanding Items

- **Business Module Endpoints:** CRM, Project lifecycle, Task execution, Deliverable, KPI, and Reporting APIs are deferred to subsequent phases; resource-level policies in `policies.ts` are implemented and verified against PostgreSQL ready for Stage C services.
- **Stage A High-Risk Hardening Backlog (Unchanged in Stage B):** Trusted proxy `X-Forwarded-For` handling + per-email rate-limit bucket, and pre-hash token validation / throttling on password recovery remain documented for Stage A hardening before public internet deployment.
