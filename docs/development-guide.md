# Development Guide

## Directory Responsibilities

| Path                        | Responsibility                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/`                  | Next.js App Router layouts, route groups (`(public)`, `(auth)`, `(dashboard)`), error/loading boundaries, and API Route Handlers (`api/health`).                   |
| `src/components/ui/`        | Official `shadcn/ui` primitive components generated via CLI.                                                                                                       |
| `src/components/shared/`    | Business-independent reusable layout/UI components (`PageContainer`).                                                                                              |
| `src/components/forms/`     | Shared form layout and wrapper primitives (`FormSection`).                                                                                                         |
| `src/components/feedback/`  | Loading indicators and error boundary displays.                                                                                                                    |
| `src/components/providers/` | Client-side React Context providers (`AppProviders`).                                                                                                              |
| `src/modules/`              | Feature-oriented domain modules (`auth`, `clients`, `sales`, `projects`, `tasks`, etc.).                                                                           |
| `src/lib/`                  | Core shared utilities (`env.ts`, `prisma.ts`, `utils.ts`, `constants.ts`, `api-response.ts`, `errors/`, `validations/`).                                           |
| `src/server/`               | Server-side infrastructure: Prisma factory (`database/`), `BaseService` (`services/`), `BaseRepository` (`repositories/`), and RBAC/security guards (`security/`). |
| `src/hooks/`                | Reusable client React hooks (`useMounted`).                                                                                                                        |
| `src/types/`                | Shared TypeScript interfaces (`ApiResponse`, `PaginatedResult`).                                                                                                   |
| `src/config/`               | Static application configuration (`siteConfig`).                                                                                                                   |
| `prisma/`                   | Prisma schema, future migrations, and seed entry point.                                                                                                            |
| `scripts/`                  | Operational CLI scripts (`test-database.ts`).                                                                                                                      |
| `tests/`                    | Unit (`tests/unit/`), integration (`tests/integration/`), and E2E (`tests/e2e/`) test suites.                                                                      |

## Adding a New Feature Module (Phase 2+)

1. Create subdirectories inside `src/modules/<module>/` as needed:
   - `types/` for module-specific DTOs and Prisma inferred types
   - `validators/` for Zod schemas
   - `services/` for `BaseService` subclasses
   - `components/` for feature-specific React components
2. Export the module's public API from `src/modules/<module>/index.ts`.
3. Keep database queries inside repositories/services—never query Prisma directly from Client Components or `page.tsx` UI markup.

## Adding a Reusable Component

- **UI primitive from shadcn/ui:** Run `npx shadcn@latest add <component>` so it installs into `src/components/ui/`.
- **App-wide non-business component:** Place it in `src/components/shared/`, `src/components/forms/`, or `src/components/feedback/`.
- **Feature-specific component:** Place it in `src/modules/<module>/components/`.

## Adding a Service

1. Extend `BaseService` from `@/server/services/base-service`.
2. Accept `ServiceContext` for request tracing and future actor authorization.
3. Validate inputs with Zod (`parseOrThrow` from `@/lib/validations`) before calling repositories or Prisma.
4. Throw typed operational errors (`BadRequestError`, `NotFoundError`, `ConflictError`, etc.) from `@/lib/errors`.

## Adding Validation

1. Reuse shared schemas from `@/lib/validations` (`nonEmptyStringSchema`, `emailSchema`, `idSchema`, `paginationSchema`, `dateRangeSchema`).
2. Define domain schemas with `zod` and infer TypeScript types using `z.infer<typeof mySchema>`.
3. Always validate incoming Route Handler and Server Action payloads on the server.
