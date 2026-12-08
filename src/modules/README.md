/**
 * Feature Modules Registry
 *
 * Each domain module under `src/modules/<module-name>/` will encapsulate:
 * - `components/`: Feature-specific UI components (Phase 2+)
 * - `services/`: Server-side business logic extending BaseService
 * - `validators/`: Zod input/output schemas for the domain
 * - `types/`: Domain TypeScript interfaces and inferred Prisma types
 * - `index.ts`: Public barrel export for the module
 *
 * Rule: Modules must not cross-import internal implementation files directly;
 * import from a module's `index.ts` or shared infrastructure under `src/lib/` / `src/server/`.
 */

export interface DomainModuleDescriptor {
  readonly id: string;
  readonly name: string;
  readonly status: "foundation";
}
