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

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalBoolStringSchema = z.preprocess(
  emptyToUndefined,
  z.enum(["true", "false"]).optional(),
);

const originListSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .transform((raw) =>
      raw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .refine(
      (origins) =>
        origins.every((origin) => {
          try {
            const parsed = new URL(origin);
            return parsed.protocol === "http:" || parsed.protocol === "https:";
          } catch {
            return false;
          }
        }),
      "APP_ORIGIN entries must be valid http:// or https:// URLs.",
    )
    .optional(),
);

const authEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  AUTH_SESSION_TTL_HOURS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(720).default(24),
  ),
  AUTH_RESET_TOKEN_TTL_MINUTES: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(5).max(120).default(30),
  ),
  AUTH_EXPOSE_DEV_RESET_TOKEN: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).default("false"),
  ),
  AUTH_COOKIE_NAME: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[A-Za-z0-9_.-]+$/, "AUTH_COOKIE_NAME contains invalid characters.")
      .optional(),
  ),
  AUTH_COOKIE_SECURE: optionalBoolStringSchema,
  APP_ORIGIN: originListSchema,
  AUTH_RATE_LIMIT_MAX_ATTEMPTS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).default(5),
  ),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(60).max(86400).default(900),
  ),
  AUTH_RATE_LIMIT_LOCKOUT_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(60).max(86400).default(900),
  ),
  AUTH_RATE_LIMIT_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(16, "AUTH_RATE_LIMIT_SECRET must be at least 16 characters.").optional(),
  ),
  AUTH_TRUST_PROXY: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).default("false"),
  ),
  AUTH_TRUSTED_PROXY_HOPS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(5).default(1),
  ),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface AuthEnv {
  nodeEnv: "development" | "test" | "production";
  sessionTtlHours: number;
  resetTokenTtlMinutes: number;
  exposeDevResetToken: boolean;
  cookieName: string;
  cookieSecure: boolean;
  allowedOrigins: string[];
  rateLimitMaxAttempts: number;
  rateLimitWindowSeconds: number;
  rateLimitLockoutSeconds: number;
  rateLimitSecret?: string;
  trustProxy: boolean;
  trustedProxyHops: number;
}

const smtpEnvSchema = z.object({
  SMTP_HOST: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(255).optional()),
  SMTP_PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(587),
  ),
  SMTP_SECURE: z.preprocess(emptyToUndefined, z.enum(["true", "false"]).default("false")),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().trim().max(255).optional()),
  SMTP_PASS: z.preprocess(emptyToUndefined, z.string().max(500).optional()),
  SMTP_FROM: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(3).max(255).optional(),
  ),
});

export interface SmtpEnv {
  configured: boolean;
  host?: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from?: string;
}

export interface ReportingEnv {
  reportingTimezone: string;
  defaultCurrency: string;
}

export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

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

/**
 * Validates and returns Stage A authentication and session security configuration.
 * Never exposes secrets; keeps AUTH_EXPOSE_DEV_RESET_TOKEN strictly disabled in production.
 */
export function getAuthEnv(): AuthEnv {
  const parsed = authEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    AUTH_SESSION_TTL_HOURS: process.env.AUTH_SESSION_TTL_HOURS,
    AUTH_RESET_TOKEN_TTL_MINUTES: process.env.AUTH_RESET_TOKEN_TTL_MINUTES,
    AUTH_EXPOSE_DEV_RESET_TOKEN: process.env.AUTH_EXPOSE_DEV_RESET_TOKEN,
    AUTH_COOKIE_NAME: process.env.AUTH_COOKIE_NAME,
    AUTH_COOKIE_SECURE: process.env.AUTH_COOKIE_SECURE,
    APP_ORIGIN: process.env.APP_ORIGIN,
    AUTH_RATE_LIMIT_MAX_ATTEMPTS: process.env.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
    AUTH_RATE_LIMIT_WINDOW_SECONDS: process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    AUTH_RATE_LIMIT_LOCKOUT_SECONDS: process.env.AUTH_RATE_LIMIT_LOCKOUT_SECONDS,
    AUTH_RATE_LIMIT_SECRET: process.env.AUTH_RATE_LIMIT_SECRET,
    AUTH_TRUST_PROXY: process.env.AUTH_TRUST_PROXY,
    AUTH_TRUSTED_PROXY_HOPS: process.env.AUTH_TRUSTED_PROXY_HOPS,
  });

  if (!parsed.success) {
    throw new Error(`Invalid auth environment configuration: ${formatZodIssues(parsed.error)}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === "production";
  const cookieSecure =
    data.AUTH_COOKIE_SECURE !== undefined ? data.AUTH_COOKIE_SECURE === "true" : isProd;
  const cookieName =
    data.AUTH_COOKIE_NAME ??
    (isProd && cookieSecure ? "__Host-doptortech_session" : "doptortech_session");

  if (cookieName.startsWith("__Host-") && !cookieSecure) {
    throw new Error(
      "Invalid auth environment configuration: __Host- session cookies require AUTH_COOKIE_SECURE=true.",
    );
  }

  // Enforce strict runtime block so dev reset token exposure is impossible in production.
  const exposeDevResetToken = !isProd && data.AUTH_EXPOSE_DEV_RESET_TOKEN === "true";

  const allowedOrigins = (data.APP_ORIGIN ?? []).map((url) => new URL(url).origin);

  if (isProd && allowedOrigins.length === 0) {
    throw new Error(
      "Invalid auth environment configuration: APP_ORIGIN is required when NODE_ENV=production.",
    );
  }

  if (isProd && (!data.AUTH_RATE_LIMIT_SECRET || data.AUTH_RATE_LIMIT_SECRET.length < 32)) {
    throw new Error(
      "Invalid auth environment configuration: AUTH_RATE_LIMIT_SECRET (minimum 32 characters) is required when NODE_ENV=production.",
    );
  }

  return {
    nodeEnv: data.NODE_ENV,
    sessionTtlHours: data.AUTH_SESSION_TTL_HOURS,
    resetTokenTtlMinutes: data.AUTH_RESET_TOKEN_TTL_MINUTES,
    exposeDevResetToken,
    cookieName,
    cookieSecure,
    allowedOrigins,
    rateLimitMaxAttempts: data.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
    rateLimitWindowSeconds: data.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    rateLimitLockoutSeconds: data.AUTH_RATE_LIMIT_LOCKOUT_SECONDS,
    rateLimitSecret: data.AUTH_RATE_LIMIT_SECRET,
    trustProxy: data.AUTH_TRUST_PROXY === "true",
    trustedProxyHops: data.AUTH_TRUSTED_PROXY_HOPS,
  };
}

/**
 * Validates optional server-only SMTP configuration.
 * Returns `configured: false` when `SMTP_HOST` or `SMTP_FROM` is unset so callers
 * can safely report unconfigured delivery without leaking credentials.
 */
export function getSmtpEnv(): SmtpEnv {
  const parsed = smtpEnvSchema.safeParse({
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
  });

  if (!parsed.success) {
    throw new Error(`Invalid SMTP environment configuration: ${formatZodIssues(parsed.error)}`);
  }

  const d = parsed.data;
  const configured = Boolean(d.SMTP_HOST && d.SMTP_FROM);
  return {
    configured,
    host: d.SMTP_HOST,
    port: d.SMTP_PORT,
    secure: d.SMTP_SECURE === "true",
    user: d.SMTP_USER,
    pass: d.SMTP_PASS,
    from: d.SMTP_FROM,
  };
}

/**
 * Returns the validated organization reporting timezone (defaults to `Asia/Dhaka`)
 * and reporting currency (`USD`). Rejects invalid IANA timezones fail-closed.
 */
export function getReportingEnv(): ReportingEnv {
  const rawTz =
    process.env.REPORTING_TIMEZONE?.trim() ||
    process.env.APP_TIMEZONE?.trim() ||
    "Asia/Dhaka";

  if (!isValidIanaTimeZone(rawTz)) {
    throw new Error(
      `Invalid reporting timezone configuration "${rawTz}". Set a valid IANA timezone such as "Asia/Dhaka" or "UTC".`,
    );
  }

  const rawCurrency = (process.env.REPORTING_CURRENCY?.trim() || "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(rawCurrency)) {
    throw new Error(`Invalid REPORTING_CURRENCY "${rawCurrency}". Must be a 3-letter ISO currency code.`);
  }

  return {
    reportingTimezone: rawTz,
    defaultCurrency: rawCurrency,
  };
}
