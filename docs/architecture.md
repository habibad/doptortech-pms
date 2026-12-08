# Architecture Guide

## Overview

DoptorTech PMS is structured as a modular, feature-oriented Next.js App Router full-stack application. Phase 1 establishes the infrastructure layer so future business modules (Client Queries, Sales, Projects, Tasks, Milestones, Deliverables, Communications, Handovers, Notifications, Performance/KPI, Cancellations, Refunds, Reports, and Audit Logs) can be developed independently without tightly coupling UI, HTTP routes, business logic, and database queries.

## Next.js App Router Conventions

- **Next.js `16.5.1`** runs with `cacheComponents: true`, `partialPrefetching: true`, and Turbopack CSS processing (`@tailwindcss/turbopack`).
- **React Server Components by default:** Pages, layouts, and data-fetching containers stay on the server unless browser interactivity (`useState`, event handlers, browser APIs, or client-only hooks) requires `"use client"`.
- **Dynamic Request Boundaries:** Request-time `GET` Route Handlers (such as `src/app/api/health/route.ts`) call `await connection()` from `next/server` before reading runtime timestamps or uncached database state so Cache Components does not attempt static prerendering.
- **Route Groups:**
  - `src/app/(public)/`: Publicly accessible landing/status routes (`/`).
  - `src/app/(auth)/`: Reserved for Phase 2 authentication routes.
  - `src/app/(dashboard)/`: Reserved for Phase 2 protected application shell and workspace routes.
  - `src/app/api/`: Route Handlers (`GET /api/health`).

## Modular Feature Architecture

Domain code is organized under `src/modules/<domain>/`:

- `auth`, `users`, `clients`, `sales`, `projects`, `tasks`, `milestones`, `deliverables`, `communications`, `handovers`, `notifications`, `performance`, `cancellations`, `refunds`, `reports`, `audit`.

Each domain module exposes a barrel `index.ts` and will contain `components/`, `services/`, `validators/`, and `types/` as features are implemented in later phases.

## Server / Client Boundaries

- **Server-Only Guard (`server-only`):** `src/lib/prisma.ts` and `src/lib/env.server.ts` import `"server-only"` so accidental imports from Client Components fail at build time.
- **CLI & Script Reuse:** `src/server/database/prisma-client.ts` and `src/lib/env.ts` do not import `"server-only"` directly, allowing Node.js scripts (`scripts/test-database.ts`, `prisma/seed.ts`) and Vitest tests to share the exact same Prisma/PostgreSQL factory and Zod env validation without code duplication.
- **Service & Repository Layer:**
  - `src/server/services/base-service.ts`: Service boundary contract (`BaseService`, `ServiceContext`).
  - `src/server/repositories/base-repository.ts`: Prisma repository base contract (`BaseRepository`).
  - `src/server/security/permissions.ts`: RBAC permission tokens and guard stubs for Phase 2+ authentication.

## Database Access Strategy

- Prisma ORM `7.10.1` generates TypeScript source into `src/generated/prisma` (excluded from Git and ESLint/Prettier, regenerated via `npm run db:generate` or `postinstall`).
- All PostgreSQL connections use `@prisma/adapter-pg` backed by a `pg.Pool`.
- In development, `getPrismaClient()` caches the `Pool` and `PrismaClient` on `globalThis` to avoid connection exhaustion during Next.js hot reloads.

## Reusable Component Strategy

- `src/components/ui/`: Official `shadcn/ui` primitives (`base-nova` style, Tailwind CSS v4). Keep generated primitives clean and avoid duplicating them inside modules.
- `src/components/shared/`: Business-independent layout and structural primitives (`PageContainer`).
- `src/components/forms/`: Reusable form building blocks (`FormSection`).
- `src/components/feedback/`: Loading and error boundary UI (`LoadingSpinner`, `ErrorBoundaryView`).
- `src/components/providers/`: Client root providers (`AppProviders` wrapping `ThemeProvider`, `TooltipProvider`, and `Toaster`).

## Security Status (Phase 1 vs Future Phases)

**Implemented in Phase 1:**

- Strict server/client module isolation (`server-only` boundaries on DB and server env).
- Zod validation of environment variables (`src/lib/env.ts`).
- Safe error normalization (`src/lib/errors/app-error.ts`) that prevents leaking stack traces or DB credentials to HTTP clients.
- Safe `/api/health` response format.

**Deferred to Later Phases (Not Yet Implemented):**

- User authentication, password hashing, and session management (`auth` module).
- Runtime RBAC enforcement on routes and Server Actions.
- Rate limiting, CSRF protection for mutations, and persistent audit logging.
