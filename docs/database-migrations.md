# Database Migration Workflow

DoptorTech PMS uses **Prisma Migrate** (`prisma@7.10.1`) with SQL-level PostgreSQL constraints stored alongside generated DDL in `prisma/migrations/`.

## Migration Commands

- **Validate schema before creating migrations:**
  ```bash
  npm run db:validate
  ```
- **Create an editable migration without applying immediately (recommended when adding custom PostgreSQL constraints/triggers):**
  ```bash
  npx prisma migrate dev --name <migration_name> --create-only
  ```
- **Apply pending development migrations:**
  ```bash
  npm run db:migrate
  ```
- **Apply migrations in staging/production:**
  ```bash
  npm run db:migrate:deploy
  ```
- **Inspect migration status:**
  ```bash
  npx prisma migrate status
  ```
- **Regenerate Prisma Client after schema/migration changes:**
  ```bash
  npm run db:generate
  ```

## Rules

1. Never use `prisma db push` in place of tracked migration files.
2. Never run destructive database resets (`migrate reset` / `DROP`) without explicit approval.
3. Always inspect generated `migration.sql` before applying and preserve `ON DELETE RESTRICT` on historical, financial, and audit tables.
