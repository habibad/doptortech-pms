import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z
    .string()
    .trim()
    .min(1, "NEXT_PUBLIC_APP_NAME is required and cannot be empty."),
});

const databaseUrlSchema = z
  .string()
  .trim()
  .min(1, "DATABASE_URL is required.")
  .refine(
    (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "DATABASE_URL must be a valid PostgreSQL connection string (postgresql:// or postgres://).",
  );

const serverEnvSchema = publicEnvSchema.extend({
  NODE_ENV: nodeEnvSchema,
  DATABASE_URL: z.string().trim().optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
}

/**
 * Validates and returns public (client-safe) environment variables.
 * Uses direct property access so Next.js can inline NEXT_PUBLIC_* variables.
 */
export function getPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  });

  if (!parsed.success) {
    throw new Error(`Invalid public environment configuration: ${formatZodIssues(parsed.error)}`);
  }

  return parsed.data;
}

/**
 * Validates and returns server-side environment variables.
 * Never expose the returned object to Client Components.
 */
export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    DATABASE_URL: process.env.DATABASE_URL,
  });

  if (!parsed.success) {
    throw new Error(`Invalid server environment configuration: ${formatZodIssues(parsed.error)}`);
  }

  return parsed.data;
}

/**
 * Returns the validated DATABASE_URL if configured, or null when unset/empty.
 */
export function getDatabaseUrl(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    return null;
  }

  const parsed = databaseUrlSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid DATABASE_URL configuration: ${formatZodIssues(parsed.error)}`);
  }

  return parsed.data;
}

/**
 * Returns true when a syntactically valid DATABASE_URL is configured.
 */
export function isDatabaseConfigured(): boolean {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    return false;
  }

  return databaseUrlSchema.safeParse(raw).success;
}

/**
 * Requires a valid DATABASE_URL or throws a clear configuration error.
 */
export function requireDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();
  const parsed = databaseUrlSchema.safeParse(raw ?? "");

  if (!parsed.success) {
    throw new Error(
      `Database configuration missing or invalid (${formatZodIssues(parsed.error)}). ` +
        "Set DATABASE_URL in your local .env file before connecting to PostgreSQL.",
    );
  }

  return parsed.data;
}

/**
 * Validates environment variables on demand.
 * Pass `{ requireDatabase: true }` in contexts that require an active PostgreSQL connection.
 */
export function validateEnv(options: { requireDatabase?: boolean } = {}): ServerEnv {
  const env = getServerEnv();

  if (options.requireDatabase) {
    requireDatabaseUrl();
  }

  return env;
}
