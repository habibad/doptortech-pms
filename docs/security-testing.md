# Security Testing Report Specification — DoptorTech Agency PMS (Stage A)

## Automated Test Coverage

### 1. Unit Tests (`tests/unit/`)
- [auth-password.test.ts](file:///e:/doptortech-pms/tests/unit/auth-password.test.ts):
  - Native Node 24 Argon2id PHC hashing (`$argon2id$v=19$m=65536,t=3,p=1$...`) and verification.
  - Wrong-password rejection, per-hash CSPRNG salt uniqueness, plaintext exclusion.
  - Safe rejection of malformed, sentinel (`LOCKED_NO_LOGIN_SET`), unsupported-algorithm, and out-of-bounds parameter hashes.
- [auth-tokens-origin.test.ts](file:///e:/doptortech-pms/tests/unit/auth-tokens-origin.test.ts):
  - 32-byte `base64url` CSPRNG tokens & deterministic SHA-256 digests.
  - Keyed HMAC rate-limit bucket key privacy (no raw email/IP leakage).
  - Recursive `redactAuditMetadata` stripping of secrets (`password`, `tokenHash`, `cookie`, `resetToken`, etc.).
  - Production enforcement preventing `AUTH_EXPOSE_DEV_RESET_TOKEN=true` and enforcing `__Host-` + `Secure` cookies.
  - CSRF Origin/Referer/`Sec-Fetch-Site` acceptance and rejection matrix in production vs test environments.

### 2. PostgreSQL Security Integration Tests (`tests/integration/`)
- [auth-db.test.ts](file:///e:/doptortech-pms/tests/integration/auth-db.test.ts):
  - Concurrent duplicate initial `ADMIN_CEO` provisioning (`roles` row `FOR UPDATE` lock allows 1 winner, `409 ConflictError` for second).
  - Login rate-limit protection, generic invalid credentials, hashed session storage, throttled `last_active_at` updates, expiration, disabled-user/employee rejection, and non-destructive `USER_LOGOUT` revocation.
  - Password change revoking prior active sessions (`PASSWORD_CHANGED`), own-session revocation, cross-user revocation blocking (`403`), and scoped `ADMIN_CEO` revocation.
  - Atomic password reset under concurrent `Promise.allSettled` execution (`FOR UPDATE` row lock allows exactly 1 winner), expired/reused token rejection, and `PASSWORD_RESET` session revocation.
  - Concurrent atomic UPSERT rate limiting across `email_ip` and independent `ip` buckets plus lockout expiry recovery and cleanup.
- [auth-routes.test.ts](file:///e:/doptortech-pms/tests/integration/auth-routes.test.ts):
  - End-to-end Route Handler checks across `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`, `/api/auth/change-password`, `/api/auth/forgot-password`, `/api/auth/reset-password`, and `/api/auth/sessions/[id]/revoke`.

### 3. Playwright Browser E2E Tests (`tests/e2e/`)
- [foundation.spec.ts](file:///e:/doptortech-pms/tests/e2e/foundation.spec.ts):
  - Verifies unauthenticated `/dashboard` redirects to `/login?next=%2Fdashboard`.
  - Verifies invalid login feedback, authenticated sign-in, header identity display, `/api/health`, and logout returning the user to `/login` while revoking access.
- [qa-validation.spec.ts](file:///e:/doptortech-pms/tests/e2e/qa-validation.spec.ts):
  - Signs in as a temporary QA test user and verifies all 17 desktop views, responsive viewports (`1280x800`, `768x1024`, `375x812`), and 6 Role Preview profiles remain intact without console errors or horizontal overflow.

### 4. CLI Provisioning Verification (`scripts/provision-admin.ts`)
- Tested `npm run auth:provision-admin` with valid initial `ADMIN_CEO` input (exit `0`), verified duplicate run abort (exit `1`), verified login + employee link, and cleaned up the disposable verification user.

---

## Verification Commands

```bash
npm run db:validate
npm run db:generate
npx prisma migrate status
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```
