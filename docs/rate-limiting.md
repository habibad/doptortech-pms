# Login Rate Limiting — DoptorTech Agency PMS (Stage A)

## Storage & Bucket Design (`auth_rate_limits`)

Login attempts are tracked in PostgreSQL using `AuthRateLimit` (`auth_rate_limits`), keyed exclusively by domain-separated HMAC-SHA256 digests:

- **Combined Bucket (`email_ip`):** `email_ip:<HMAC-SHA256(secret, "email_ip:" + normalizedEmail + "|" + ip)>`
- **Independent IP Bucket (`ip`):** `ip:<HMAC-SHA256(secret, "ip:" + ip)>`

Raw email addresses and raw client IP addresses are never stored inside `auth_rate_limits.bucket_key`.

---

## Configurable Thresholds

| Setting | Env Var | Default | Behavior |
|---|---|---:|---|
| Combined threshold | `AUTH_RATE_LIMIT_MAX_ATTEMPTS` | `5` | Locks `(email + ip)` bucket on 5th consecutive failure within window |
| IP threshold | Derived (`3x` combined) | `15` | Protects against password spraying across different emails from one IP |
| Counting window | `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `900` (15m) | Window resets automatically to `1` once elapsed |
| Lockout duration | `AUTH_RATE_LIMIT_LOCKOUT_SECONDS` | `900` (15m) | Blocks further login attempts with HTTP `429` + `Retry-After` header |

---

## Concurrency Safety

Failed attempts do **not** use application-level read-then-write increments. Instead, `recordFailedLoginAttempt` executes a single atomic PostgreSQL statement (`INSERT INTO auth_rate_limits ... ON CONFLICT (bucket_key) DO UPDATE ... RETURNING attempt_count, locked_until`).

This ensures:
- Simultaneous bursts of invalid login requests cannot bypass the `maxAttempts` counter.
- Expired windows (`window_started_at + window <= NOW()`) and expired lockouts (`locked_until <= NOW()`) reset cleanly inside the same atomic SQL update.
- Valid login clears the `(email + ip)` bucket and unlocked `ip` failure counter atomically inside the login transaction.

---

## Operational & Deployment Limitations

- **Reverse Proxy Header Trust:** Client IP extraction relies on `x-forwarded-for` / `x-real-ip`. Deploy behind a trusted reverse proxy that strips client-spoofed forwarding headers.
- **Database Overhead:** PostgreSQL-backed rate limiting avoids introducing Redis in Stage A, at the cost of one DB check + upsert on failed logins. High-volume DDoS bursts should still be rate-limited at the CDN/reverse-proxy edge ahead of the Next.js server.
- **Clock Consistency:** Multi-instance deployments rely on PostgreSQL server timestamps (`NOW()` passed or consistent UTC `Date`) and database transactional guarantees.
