# Session Security — DoptorTech Agency PMS (Stage A)

## Database Session Model (`user_sessions`)

`UserSession` stores only the cryptographic SHA-256 hash of each opaque 32-byte (`base64url`) session token:

- `id` (`UUID` PK)
- `user_id` (`UUID` FK -> `users.id`, `ON DELETE CASCADE`)
- `token_hash` (`VARCHAR(255)` `UNIQUE`)
- `expires_at` (`TIMESTAMPTZ`)
- `revoked_at` (`TIMESTAMPTZ`, nullable)
- `revocation_reason` (`VARCHAR(120)`, nullable)
- `last_active_at` (`TIMESTAMPTZ`, nullable)
- `ip_address` (`VARCHAR(64)`, nullable)
- `user_agent` (`VARCHAR(512)`, nullable)
- `created_at` (`TIMESTAMPTZ`)

Raw session tokens are never stored in PostgreSQL, logs, audit rows, or JSON response bodies.

---

## Session Validation Rules (`validateSessionToken`)

On every authenticated request:

1. Compute `SHA-256(rawToken)` and query `user_sessions` by `token_hash`.
2. Reject (`null`) unless:
   - Session record exists
   - `revoked_at IS NULL`
   - `expires_at > NOW()`
   - `user.is_active === true`
   - Associated employee (when linked) has `employee.is_active === true`
3. Throttle `last_active_at` writes to at most once every `5 minutes` (`DEFAULT_ACTIVITY_THROTTLE_MS = 300_000`) to avoid redundant write amplification.

---

## Cookie Security Configuration (`src/server/auth/cookies.ts`)

| Attribute | Value | Notes |
|---|---|---|
| Cookie Name | `__Host-doptortech_session` (HTTPS prod) / `doptortech_session` (dev/HTTP) | `__Host-` binds cookie strictly to origin (`Secure`, `Path=/`, no `Domain`) |
| `HttpOnly` | `true` | Blocks `document.cookie` JavaScript access |
| `SameSite` | `"lax"` | Protects top-level navigation and blocks cross-site subresource POSTs |
| `Secure` | `true` in production unless `AUTH_COOKIE_SECURE="false"` | Set `AUTH_COOKIE_SECURE=false` only for local non-TLS `http://127.0.0.1` testing |
| `Path` | `/` | Site-wide path binding |
| `Expires` | `now + AUTH_SESSION_TTL_HOURS` | Default `24h` |

---

## Non-Destructive Session Revocation

Active sessions are revoked via `revoked_at` and `revocation_reason` rather than deleted during logout or password updates:

| Event | Reason Code | Scope |
|---|---|---|
| User Logout (`POST /api/auth/logout`) | `USER_LOGOUT` | Current session |
| Self Revocation (`POST /api/auth/sessions/[id]/revoke`) | `USER_REVOKED_SESSION` | Targeted session owned by caller |
| Admin Revocation (`POST /api/auth/sessions/[id]/revoke`) | `ADMIN_REVOKED_SESSION` | Targeted session (narrow `ADMIN_CEO` check in Stage A) |
| Password Change (`POST /api/auth/change-password`) | `PASSWORD_CHANGED` | All active sessions for user (forces re-authentication) |
| Password Reset (`POST /api/auth/reset-password`) | `PASSWORD_RESET` | All active sessions for user |

---

## Origin & CSRF Protection (`src/server/auth/origin.ts`)

State-changing auth routes enforce `assertValidMutationOrigin(request)` before reading cookies or mutating DB state:

- Rejects `Sec-Fetch-Site: cross-site` (`403 Forbidden`).
- Validates `Origin` (or `Referer` when `Origin` is absent) against `APP_ORIGIN` and expected server host.
- Rejects `"null"` origins unconditionally (`403`).
- In `NODE_ENV === "production"`, requests missing both `Origin` and `Referer` are rejected (`403`).
- In `development`/`test`, headerless local test calls are permitted only if `Sec-Fetch-Site` is not `cross-site`.
