# Password Reset Flow — DoptorTech Agency PMS (Stage A)

## Token Generation (`POST /api/auth/forgot-password`)

1. Requests validate `Origin` and Zod `emailSchema` (normalized trimmed lowercase).
2. The endpoint ALWAYS returns HTTP `200` with a neutral response (`"If an active account matches that email, a password reset link has been prepared."`) regardless of account existence or active status, preventing account enumeration.
3. For active eligible accounts:
   - Existing unused reset tokens (`used_at IS NULL`) for that user are marked consumed (`used_at = NOW()`).
   - A fresh `32`-byte CSPRNG `base64url` token is generated; only its SHA-256 hex digest is persisted in `password_reset_tokens.token_hash`.
   - Expiry defaults to `AUTH_RESET_TOKEN_TTL_MINUTES` (`30` minutes).
   - `AUTH_PASSWORD_RESET_REQUESTED` is written to `audit_logs` (with zero raw tokens or secrets).
4. **Development-Only Sink Gate:**
   - No mail provider is configured in Stage A; the API never falsely claims an email was sent.
   - `devResetToken` is returned **only** when `NODE_ENV !== "production"` **and** `AUTH_EXPOSE_DEV_RESET_TOKEN="true"`. In `NODE_ENV === "production"`, `getAuthEnv()` forces `exposeDevResetToken = false`.

---

## Atomic Password Reset (`POST /api/auth/reset-password`)

1. Validates `Origin` and `{ token, newPassword }` (`strongPasswordSchema`).
2. Computes the new Argon2id hash **outside** the PostgreSQL transaction to minimize lock hold times.
3. Opens a PostgreSQL transaction (`db.$transaction`):
   - Acquires an exclusive row lock: `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = $1 FOR UPDATE`.
   - Rejects (`400 BadRequestError`) if missing, `used_at IS NOT NULL`, `expires_at <= NOW()`, or `user.is_active === false`.
   - Atomically sets `used_at = NOW()` on the matched token (`count === 1` verification) and marks any remaining unused tokens for that user as used.
   - Updates `users.password_hash`.
   - Revokes all active `user_sessions` (`revocation_reason = 'PASSWORD_RESET'`).
   - Records `AUTH_PASSWORD_RESET_COMPLETED` in `audit_logs`.
4. Clears any session cookie on the HTTP response and redirects the UI user to `/login`.

Two simultaneous concurrent requests carrying the same token serialize on `SELECT ... FOR UPDATE`; the first consumes the token and updates the password, while the second sees `used_at IS NOT NULL` and fails cleanly.
