# DoptorTech PMS

Centralized agency **Project Management System** technical foundation (Phase 1).

This repository establishes the Next.js App Router architecture, TypeScript strict configuration, Tailwind CSS v4 + shadcn/ui component primitives, Prisma ORM 7 + PostgreSQL driver adapter configuration, environment validation, testing setup, and code quality tooling. Business UI and domain workflows are deferred to subsequent phases.

## Technology Stack

- **Framework:** Next.js `16.5.1` (App Router, Cache Components enabled)
- **UI Library:** React `19.3.1`
- **Language:** TypeScript `5.9.3` (strict mode)
- **Styling & UI Primitives:** Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `shadcn/ui`, `lucide-react`
- **Database & ORM:** PostgreSQL + Prisma ORM `7.10.1` (`prisma-client` generator, `@prisma/adapter-pg`, `pg`, `dotenv`)
- **Validation:** Zod `4.6.7`
- **Code Quality:** ESLint `10`, Prettier `3.10.2`, `eslint-config-prettier`
- **Testing:** Vitest `5.1.2`, React Testing Library, Playwright `1.65.2`

## Prerequisites

- **Node.js:** `v24.15.0+` (verified on `v24.22.0` LTS)
- **npm:** `11.x`
- **PostgreSQL:** Local or accessible PostgreSQL server (PostgreSQL 17 detected on Windows)

## Installation

1. Install dependencies (automatically runs `prisma generate` via `postinstall`):

   ```bash
   npm install
   ```

2. Configure environment variables:

   Copy `.env.example` to `.env` if `.env` does not exist, and set your PostgreSQL connection string:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/doptortech_pms?schema=public"
   NODE_ENV=development
   NEXT_PUBLIC_APP_NAME="DoptorTech PMS"
   ```

   Never commit `.env` or expose `DATABASE_URL` in client-side code or `NEXT_PUBLIC_*` variables.

## Development Commands

```bash
npm run dev          # Start Next.js development server
npm run build        # Create production build
npm run start        # Run production server
npm run lint         # Run ESLint across the repository
npm run typecheck    # Run TypeScript type checking (`tsc --noEmit`)
npm run format       # Format codebase with Prettier
npm run format:check # Verify formatting without modifying files
```

## Database & Prisma Commands

```bash
npm run db:validate       # Validate prisma/schema.prisma
npm run db:generate       # Generate Prisma Client to src/generated/prisma
npm run db:migrate        # Create and apply development migrations
npm run db:migrate:deploy # Apply pending migrations in production
npm run db:studio         # Open Prisma Studio
npm run db:seed           # Run prisma/seed.ts
npm run db:test           # Verify PostgreSQL connectivity (SELECT 1)
```

## Health Check Endpoint

- `GET /api/health` returns application status, environment name, UTC timestamp, and safe database connectivity status (`200` when connected, `503` when unconfigured or unavailable) without exposing credentials, paths, or stack traces.

## Testing Commands

```bash
npm test             # Run unit and integration tests with Vitest
npm run test:watch   # Run Vitest in watch mode
npm run test:e2e     # Run Playwright end-to-end tests
```

## Further Documentation

- [Architecture Guide](docs/architecture.md)
- [Database Setup Guide](docs/database-setup.md)
- [Development Guide](docs/development-guide.md)
- [Coding Standards](docs/coding-standards.md)
