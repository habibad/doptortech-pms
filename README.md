# DoptorTech Agency PMS

Production Project Management System built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Prisma ORM 7, and PostgreSQL.

## Technology Stack

- **Framework:** Next.js `16.5.1` (App Router, Cache Components & Partial Prefetching enabled)
- **UI Library:** React `19.3.1`, Tailwind CSS `4.3.3`, `shadcn/ui`, `lucide-react`
- **Database & ORM:** PostgreSQL + Prisma ORM `7.10.1` (`@prisma/adapter-pg`, `pg`)
- **Validation & Security:** Zod `4.6.7`, Argon2id password hashing, SHA-256 server-side sessions, database-driven RBAC, origin/CSRF validation, rate limiting, and CSP/security headers

## Prerequisites

- **Node.js:** `>=24.0.0 <25.0.0` (LTS v24)
- **PostgreSQL:** PostgreSQL 15+ (local on VPS or managed PostgreSQL with SSL)
- **Reverse Proxy (VPS Production):** Nginx or Caddy with HTTPS (Let's Encrypt)

## Production VPS Deployment (GitHub → Ubuntu VPS)

1. **Clone from GitHub & install dependencies:**

   ```bash
   git clone <YOUR_GITHUB_REPO_URL> doptortech-pms
   cd doptortech-pms
   npm ci
   ```

   (`postinstall` runs `prisma generate` automatically.)

2. **Create `.env` from `.env.example` and configure production values:**

   ```bash
   cp .env.example .env
   ```

   Required production settings in `.env`:

   - `NODE_ENV=production`
   - `DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/doptortech_pms?schema=public"` (add `?sslmode=verify-full` for remote/managed PostgreSQL)
   - `APP_ORIGIN="https://your-domain.com"`
   - `AUTH_RATE_LIMIT_SECRET="<at least 32 random chars>"` (generate with `openssl rand -hex 32`)
   - `AUTH_TRUST_PROXY=true` and `AUTH_TRUSTED_PROXY_HOPS=1` (when behind Nginx/Caddy)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (optional; leave blank if email delivery is disabled)
   - `REPORTING_TIMEZONE="Asia/Dhaka"` and `REPORTING_CURRENCY="USD"`

   > Never commit `.env` to Git. Keep `AUTH_EXPOSE_DEV_RESET_TOKEN=false`.

3. **Apply Prisma migrations & seed baseline RBAC/lookup data:**

   ```bash
   npm run db:migrate:deploy
   npm run db:seed
   ```

4. **Provision the initial `ADMIN_CEO` account (if starting from an empty database):**

   ```bash
   npm run auth:provision-admin
   ```

5. **Run production preflight checks, verify SMTP (if configured), and build:**

   ```bash
   npm run env:check
   npm run smtp:verify
   npm run build
   ```

6. **Start the production server (e.g., via PM2 or systemd on port `3000` behind Nginx HTTPS):**

   ```bash
   npm run start
   ```

   Optional background cron (every 5–15 minutes) for email outbox retries and daily deadline/high-priority scans:

   ```bash
   npm run notifications:process
   ```

## Operational Commands

```bash
npm run dev                   # Start Next.js development server
npm run build                 # Create production build
npm run start                 # Start production server
npm run lint                  # Run ESLint
npm run typecheck             # Run Next typegen + TypeScript strict check
npm run format:check          # Verify Prettier formatting
npm run db:validate           # Validate prisma/schema.prisma
npm run db:generate           # Generate Prisma Client to src/generated/prisma
npm run db:migrate:deploy     # Apply pending migrations in production
npm run db:seed               # Seed roles, permissions, lookup tables & KPI formulas
npm run db:test               # Verify PostgreSQL connectivity (SELECT 1)
npm run env:check             # Validate production environment configuration
npm run smtp:verify           # Verify SMTP connection & credentials
npm run auth:provision-admin  # Provision initial ADMIN_CEO user interactively
npm run notifications:process # Scan reminders & process pending email outbox
```

## Health Check Endpoint

- `GET /api/health` returns `{ status, timestamp, database }` (`200` when connected, `503` when database connectivity fails) without exposing secrets or stack traces.
