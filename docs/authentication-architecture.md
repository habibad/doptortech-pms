# Authentication Architecture — DoptorTech Agency PMS (Phase 2.3 — Stage A)

## Overview

DoptorTech Agency PMS uses a server-authoritative, database-backed session authentication architecture built for internal agency staff across six canonical roles:

- `ADMIN_CEO`
- `PROJECT_ASSIGNER`
- `PROJECT_MANAGER`
- `SALES_MANAGER`
- `SALES_MEMBER`
- `DEVELOPER`

No client-login portal or `DEVELOPER_MANAGER` role exists in the authentication model.

---

## Core Architectural Boundaries

| Layer | Responsibility | Source Location |
|---|---|---|
| Schema & Migrations | `users`, `user_sessions`, `password_reset_tokens`, `auth_rate_limits`, `audit_logs` | `prisma/schema.prisma`, `prisma/migrations/20261210085330_add_auth_session_security/` |
| Env Configuration | Validates session TTL, reset TTL, cookie flags, `APP_ORIGIN`, rate-limit policy | `src/lib/env.ts`, `src/lib/env.server.ts` |
| Crypto & Security Helpers | Argon2id password KDF, CSPRNG tokens, SHA-256 hashing, HMAC rate-limit keys, origin validation, audit redaction | `src/server/auth/` |
| Input Validators | Strict Zod validation schemas without echoing secrets | `src/modules/auth/validators/auth.validators.ts` |
| Route Handlers | HTTP endpoints with Origin checks, safe DTOs, and `Cache-Control: no-store` | `src/app/api/auth/*/route.ts` |
| Proxy (Edge/Request Gate) | Optimistic cookie-presence redirect from protected routes to `/login` | `src/proxy.ts` |
| Server Workspace Gate | Authoritative PostgreSQL session check inside `<Suspense>` compatible with Next.js 16 `cacheComponents: true` | `src/app/(app)/layout.tsx` |
| Auth UI Routes | `/login`, `/forgot-password`, `/reset-password`, and header account menu/sign-out | `src/app/(auth)/`, `src/components/layout/app-header.tsx` |

---

## Request Authentication Lifecycle

1. **Optimistic Request Gate (`src/proxy.ts`):**
   - Excludes `/login`, `/forgot-password`, `/reset-password`, `/api/*`, and static assets.
   - Checks only whether the configured session cookie (`__Host-doptortech_session` in HTTPS production, `doptortech_session` otherwise) is present; redirects unauthenticated browser requests to `/login?next=<path>`.
   - Never treated as a security boundary by itself.
2. **Authoritative Workspace Validation (`src/app/(app)/layout.tsx`):**
   - Calls `await connection()` inside a `<Suspense>` boundary (`AuthenticatedWorkspace`) to satisfy Next.js 16.5.1 Cache Components rules.
   - Calls `getCurrentAuthenticatedUser(getPrisma())`, which hashes the cookie token via SHA-256 and verifies database expiration, revocation (`revokedAt IS NULL`), `user.isActive`, and active `employee.isActive`.
   - Passes a sanitized `AuthSessionUser` DTO (never exposing `passwordHash` or `tokenHash`) into `AuthSessionProvider`.
3. **API Handlers (`src/app/api/auth/*`):**
   - Every handler runs `await connection()`, validates request `Origin` / `Referer` / `Sec-Fetch-Site` on mutations, validates inputs via Zod, delegates transactional work to `src/server/auth/`, and returns `jsonSuccess` / `jsonError` with `Cache-Control: no-store`.

---

## Password Hashing Format (`src/server/auth/password.ts`)

- **Algorithm:** Native Node.js 24 `crypto.argon2("argon2id", ...)` executed asynchronously.
- **Parameters:** `memory = 65536` KiB, `passes = 3`, `parallelism = 1`, `tagLength = 32` bytes, `16`-byte CSPRNG salt (`crypto.randomBytes(16)`).
- **Encoding:** Versioned PHC string `$argon2id$v=19$m=65536,t=3,p=1$<salt_b64_nopad>$<hash_b64_nopad>`.
- **Verification:** Rejects malformed/unsupported strings and placeholder hashes (`LOCKED_NO_LOGIN_SET`) safely; uses `crypto.timingSafeEqual` on derived tags.

---

## Initial Administrator Provisioning

- Executed strictly via CLI: `npm run auth:provision-admin` (`tsx --conditions=react-server scripts/provision-admin.ts`).
- Prompts interactively with muted password input (or reads piped stdin lines safely for automation), validates password strength, acquires a PostgreSQL row-level `FOR UPDATE` lock on the canonical `ADMIN_CEO` role row, aborts if any active `ADMIN_CEO` exists, creates `User` + `UserRole` (`ADMIN_CEO`) + `Employee` (`Executive` department) + `AUTH_ADMIN_PROVISIONED` audit row atomically, and never prints credentials.

---

## Environment Variables (`.env.example`)

- `AUTH_SESSION_TTL_HOURS` (default `24`, range `1..720`)
- `AUTH_RESET_TOKEN_TTL_MINUTES` (default `30`, range `5..120`)
- `AUTH_EXPOSE_DEV_RESET_TOKEN` (default `false`; forcibly disabled whenever `NODE_ENV === "production"`)
- `AUTH_COOKIE_NAME` (optional override; defaults to `__Host-doptortech_session` in HTTPS production)
- `AUTH_COOKIE_SECURE` (optional `"true"` / `"false"`; defaults to `true` in production, `false` in dev/test)
- `APP_ORIGIN` (primary origin or comma-separated origins for CSRF origin checking)
- `AUTH_RATE_LIMIT_MAX_ATTEMPTS` (default `5`)
- `AUTH_RATE_LIMIT_WINDOW_SECONDS` (default `900`)
- `AUTH_RATE_LIMIT_LOCKOUT_SECONDS` (default `900`)
- `AUTH_RATE_LIMIT_SECRET` (optional HMAC secret; recommended `32+` chars in production)

---

## Known Boundaries & Deferred Scope

- Role-based permission checks (`Permission`, `RolePermission`) and business authority policies (`PROJECT_ASSIGNER`, `PROJECT_MANAGER`, `SALES_MANAGER`) belong to **Phase 2.3 — Stage B** (not yet implemented, except the narrow `ADMIN_CEO` cross-user check on `/api/auth/sessions/[id]/revoke`).
- Role Preview Switcher (`RolePreviewProvider`) remains strictly visual demo state and cannot grant server authority.
