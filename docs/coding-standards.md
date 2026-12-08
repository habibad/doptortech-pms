# Coding Standards

## TypeScript Standards

- **Strict Mode Enabled:** `strict: true` in `tsconfig.json`. All code, tests, scripts, and config files must pass `npm run typecheck` with zero errors.
- **Avoid `any`:** Use `unknown` and narrow with type guards or Zod schemas instead of `any`.
- **Explicit Boundaries:** Exported service methods, route handlers, and utility functions should declare explicit parameter and return types.
- **Use Generated Prisma Types:** Derive database model/input types from `@/generated/prisma/client` rather than duplicating types manually.

## Naming Conventions

- **React Components:** `PascalCase` (`ErrorBoundaryView`, `FoundationHomePage`).
- **Variables, Functions, Hooks:** `camelCase` (`formatCurrency`, `useMounted`, `checkDatabaseHealth`).
- **Constants & Enums:** `SCREAMING_SNAKE_CASE` for module-level constant arrays/maps (`PROJECT_STATUSES`, `APP_ROUTES`).
- **Files & Folders:** `kebab-case` for utility/component/module files (`app-error.ts`, `loading-spinner.tsx`, `prisma-client.ts`), following Next.js reserved file names (`page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx`, `error.tsx`, `not-found.tsx`).

## Import Conventions

- Use the `@/*` path alias (mapped to `./src/*`) for cross-directory imports inside `src/`.
- Never import server-only modules (`@/lib/prisma`, `@/lib/env.server`, `@/server/*`) into `"use client"` files.
- Prefer barrel exports (`@/lib/errors`, `@/lib/validations`, `@/types`) where provided.

## Code Quality & Maintainability

- **No Duplicated Logic:** Extract shared helpers rather than copying logic across modules or scripts.
- **Small, Focused Functions:** Keep functions single-purpose with shallow nesting and early returns.
- **Safe Error Handling:** Wrap route failures with `jsonError` / `toSafeErrorPayload` so internal stack traces, filesystem paths, and database details never reach clients.
- **Formatting & Linting:** Run `npm run lint` and `npm run format:check` before committing changes. Never suppress warnings or errors with `@ts-ignore` or disabled ESLint rules to hide defects.
