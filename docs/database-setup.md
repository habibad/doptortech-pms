# Database Setup Guide

DoptorTech PMS uses **PostgreSQL** with **Prisma ORM 7 (`7.10.1`)** and the **`@prisma/adapter-pg`** driver adapter.

## 1. PostgreSQL Requirement

Ensure PostgreSQL is installed and running locally (or accessible via network) and create an empty database for the project, for example:

```sql
CREATE DATABASE doptortech_pms;
```

Never hardcode or commit real database passwords in source files or documentation.

## 2. Configure `DATABASE_URL`

1. Copy `.env.example` to `.env` (if `.env` does not already exist):

   ```bash
   cp .env.example .env
   ```

2. Set `DATABASE_URL` in `.env`:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/doptortech_pms?schema=public"
   ```

## 3. Prisma ORM 7 Configuration

Prisma 7 separates schema modeling from connection configuration:

- **`prisma/schema.prisma`**:
  - Uses `provider = "prisma-client"` (not the legacy `prisma-client-js`).
  - Outputs generated code to `../src/generated/prisma`.
  - Declares `datasource db { provider = "postgresql" }` with **no** `url` property.
- **`prisma.config.ts`**:
  - Loads `.env` via `import "dotenv/config"`.
  - Configures `schema`, `migrations.path`, `migrations.seed`, and `datasource.url`.
- **`src/server/database/prisma-client.ts` & `src/lib/prisma.ts`**:
  - Imports `PrismaClient` from `@/generated/prisma/client`.
  - Instantiates `PrismaPg` from `@prisma/adapter-pg` with a `pg.Pool`.
  - Reuses a global singleton in development and enforces `server-only` imports for Next.js modules via `src/lib/prisma.ts`.

## 4. Common Prisma Workflows

### Validate Schema

```bash
npm run db:validate
```

### Generate Prisma Client

```bash
npm run db:generate
```

Generated files are written to `src/generated/prisma/` (gitignored and automatically refreshed on `npm install`).

### Run Migrations

Once business models are added in future phases and `DATABASE_URL` is configured:

```bash
npm run db:migrate -- --name <migration_name>
```

For production deployments:

```bash
npm run db:migrate:deploy
```

### Open Prisma Studio

```bash
npm run db:studio
```

## 5. Testing Database Connectivity

### CLI Connectivity Script (`scripts/test-database.ts`)

```bash
npm run db:test
```

This script loads `.env`, validates `DATABASE_URL`, connects through `PrismaPg`, runs `SELECT 1`, disconnects cleanly, and exits with a non-zero status if the database is unconfigured or unreachable.

### HTTP Health Endpoint

Start the app (`npm run dev` or `npm run start`) and query:

```
GET /api/health
```

- Returns HTTP `200` with `status: "ok"` and latency when PostgreSQL is reachable.
- Returns HTTP `503` with `database.status: "unconfigured"` or `"unavailable"` when `DATABASE_URL` is missing or PostgreSQL is unreachable.
