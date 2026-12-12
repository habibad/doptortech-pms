# DoptorTech Agency PMS — Core Backend Architecture (Phase 2.3 Stage C)

## 1. Architectural Pattern: Modular Monolith

The DoptorTech PMS backend runs inside the Next.js 16.5.1 App Router as a **Modular Monolith** with strict server-only boundaries (`import "server-only"`) separating HTTP Route Handlers, Domain Services, Repositories, Cryptographic Security Utilities, and Client Components.

### Layer Responsibilities

1. **HTTP Route Handlers (`src/app/api/**/route.ts`)**
   - Call `await connection()` for Next.js 16 Cache Components compatibility.
   - Enforce CSRF / Origin validation (`assertValidMutationOrigin`) on every state-changing endpoint (`POST`, `PUT`, `PATCH`, `DELETE`).
   - Resolve the authenticated actor from the PostgreSQL-backed session (`requireAuthenticatedUser`) and build a `ServiceContext` (`createServiceContext`).
   - Parse inputs with Zod schemas and delegate domain behavior to domain services.
   - Apply `withNoStoreHeaders` (`Cache-Control: no-store`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `CSP frame-ancestors 'none'`).
2. **Domain Services (`src/modules/<domain>/services/*.ts` & `src/server/services/base-service.ts`)**
   - Enforce DB-driven RBAC permissions (`enforceServicePermission`) and business invariants (`ConflictError`, `BadRequestError`, `NotFoundError`, `ForbiddenError`).
   - Execute expensive cryptographic operations (`hashPassword`) outside PostgreSQL transaction locks, then run related mutations (`User` + `Employee` + `UserRole` + `PasswordResetToken` + `AuditLog`) atomically inside `runInTransaction`.
3. **Repositories (`src/server/repositories/*.ts`)**
   - Use explicit Prisma 7 `select` projections (`SAFE_USER_SELECT`, `buildEmployeeDirectorySelect`, `SAFE_AUDIT_LOG_SELECT`) that **never** project `User.passwordHash` or `UserSession.tokenHash` into DTOs.
   - Enforce bounded pagination (`normalizePagination`, `buildPaginationMeta`).
   - Provide Stage B policy-scoped patterns for upcoming Phase 2.4 modules (`buildProjectReadScopeWhere`, `buildTaskReadScopeWhere`, `findAuthorizedProjectSummary`, `findAuthorizedTaskSummary` in `src/server/repositories/domain-repository-patterns.ts`).
4. **Security, Auth & Audit (`src/server/auth/*`, `src/server/security/*`)**
   - Native Node.js 24 async Argon2id (`hashPassword`, `verifyPassword` with `MAX_PASSWORD_BYTES = 1024` DoS protection).
   - CSPRNG 32-byte base64url tokens stored solely as SHA-256 hashes.
   - HMAC-SHA256 rate-limit buckets (`ip`, `email_ip`, `email`, `fp_ip`, `fp_email`, `rp_ip`, `cp_user`) with untrusted-by-default proxy header handling (`AUTH_TRUST_PROXY=false`).
   - Immutable `audit_logs` records with recursive key redaction (`redactAuditMetadata`).

---

## 2. Stage A & Stage B Hardening Resolved in Stage C

- **Trusted Proxy & Rate Limiting (`src/server/auth/origin.ts`, `src/server/auth/rate-limit.ts`)**: `extractClientIp` ignores client-supplied `X-Forwarded-For` and `X-Real-IP` headers unless `AUTH_TRUST_PROXY=true`, in which case it extracts the validated rightmost `AUTH_TRUSTED_PROXY_HOPS` entry. Login throttling enforces independent `ip`, `email_ip`, and standalone normalized `email` buckets.
- **Password Reset DoS Protection & Endpoint Throttling (`src/server/auth/auth-service.ts`, `src/app/api/auth/*`)**: `resetPasswordWithToken` verifies token existence, unused state, expiry, `User.isActive`, and `Employee.isActive` **before** calling `hashPassword` (Argon2id), then re-validates under `SELECT ... FOR UPDATE`. Atomic rate limiting covers `/api/auth/forgot-password` (`fp_ip`, `fp_email`), `/api/auth/reset-password` (`rp_ip`), and `changeUserPassword` (`cp_user`).
- **Production Secrets & Headers (`src/lib/env.ts`, `next.config.ts`)**: Production requires explicit `APP_ORIGIN` and `AUTH_RATE_LIMIT_SECRET` (>= 32 chars) and rejects `__Host-` cookies without `AUTH_COOKIE_SECURE=true`. Auth pages emit `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`.
- **Expired Auth Record Cleanup (`src/server/auth/cleanup.ts`, `scripts/cleanup-auth-state.ts`)**: `npm run auth:cleanup` prunes expired unlocked rate-limit buckets, expired unrevoked sessions past retention, and stale reset tokens.
- **Role Change Audit Integration (`src/modules/users/services/employee-management.service.ts`)**: Role updates atomically log `RBAC_ROLE_CHANGED` with actor, target user, previous roles, next roles, and optional reason.

---

## 3. Employee Onboarding & Management API Surface

All `/api/employees*` routes require `system:manage` permission resolved live from PostgreSQL (`ADMIN_CEO` via seeded permissions; no hardcoded role bypass). `/api/audit-logs` requires `audit:read`.

| Endpoint | Method | Permission | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/employees` | `GET` | `system:manage` | Search, filter, and paginate employee directory |
| `/api/employees` | `POST` | `system:manage` | Onboard employee (`INITIAL_PASSWORD` or `RESET_TOKEN_INVITE`) |
| `/api/employees/metadata` | `GET` | `system:manage` | Canonical roles, active departments, employment types |
| `/api/employees/[id]` | `GET` | `system:manage` | Fetch single employee safe DTO |
| `/api/employees/[id]` | `PATCH` | `system:manage` | Update profile (`User.name` + `Employee.*`) + audit log |
| `/api/employees/[id]/roles` | `PUT` | `system:manage` | Atomically replace canonical roles + `RBAC_ROLE_CHANGED` audit |
| `/api/employees/[id]/status` | `PATCH` | `system:manage` | Activate/deactivate account; revokes sessions on deactivation |
| `/api/audit-logs` | `GET` | `audit:read` | Paginated security & system audit trail query |

### Onboarding Credential Modes

- **`INITIAL_PASSWORD`**: Administrator supplies a strong temporary password (`strongPasswordSchema`). Server hashes via Argon2id and stores only the digest; plaintext is never returned or logged.
- **`RESET_TOKEN_INVITE`**: Server stores non-loginable sentinel `LOCKED_INVITE_RESET_REQUIRED` and issues a single-use SHA-256 `PasswordResetToken`. Outbound SMTP is not yet wired in Stage C; in non-production with `AUTH_EXPOSE_DEV_RESET_TOKEN=true`, a setup link is displayed once in the onboarding dialog.

---

## 4. Client/Server Boundary & Future Phase Extension

- Client Components import types and Zod validators strictly from `@/modules/users` and `@/modules/audit` (`index.ts`), never from `services/*.ts` (`server-only`).
- `useEffectiveCapabilities()` intersects live PostgreSQL permissions with Role Preview so visual preview can narrow controls but **never** elevate access.
- Phase 2.4 business modules (Clients, Queries, Proposals, Deals, Projects, Tasks) will build upon `src/server/repositories/domain-repository-patterns.ts` and Stage B resource policies (`src/server/security/policies.ts`).
