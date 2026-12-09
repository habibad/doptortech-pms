# Environment Setup Guide

## Required Environment Variables

| Variable | Exposure | Purpose |
|---|---|---|
| `DATABASE_URL` | Server-only | PostgreSQL connection string consumed by `prisma.config.ts` and `@prisma/adapter-pg` |
| `NODE_ENV` | Server / Build | Runtime environment (`development`, `test`, `production`) |
| `NEXT_PUBLIC_APP_NAME` | Public | Application title displayed in metadata and UI |
| `SEED_DEMO_DATA` | CLI Seed only (optional) | Set `"true"` only in local dev if optional demo org rows are desired |

## Safe `.env` Configuration Example

Copy `.env.example` to `.env` (`.env` is gitignored and must never be committed):

```env
DATABASE_URL="postgresql://postgres:CHANGE_ME@localhost:5432/doptortech_pms?schema=public"
NODE_ENV=development
NEXT_PUBLIC_APP_NAME="DoptorTech PMS"
```

## Security Practices

- Never expose `DATABASE_URL` in `NEXT_PUBLIC_*` variables or Client Components.
- Never hardcode database credentials in source files, migrations, seed scripts, or documentation.
- Validate environment variables through `src/lib/env.ts` and `src/lib/env.server.ts`.
- Verify PostgreSQL connectivity safely using:

```bash
npm run db:test
```
