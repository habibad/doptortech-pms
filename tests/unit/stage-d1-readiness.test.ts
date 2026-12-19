import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDatabasePoolEnv,
  resolveCanonicalAppOrigin,
  runEnvPreflight,
} from "@/lib/env";
import {
  BadRequestError,
  buildStructuredErrorLogEntry,
  logServerError,
} from "@/lib/errors";
import { tryResolveAppOrigin } from "@/modules/notifications/services/notification-dispatcher.service";
import {
  checkDatabaseHealth,
  createPrismaClient,
  getPrismaClient,
  isDatabaseShuttingDown,
  resetDatabaseLifecycleForTests,
  shutdownDatabase,
} from "@/server/database/prisma-client";

const ENV_KEYS = [
  "NODE_ENV",
  "NEXT_PUBLIC_APP_NAME",
  "DATABASE_URL",
  "DATABASE_POOL_MAX",
  "DATABASE_POOL_IDLE_TIMEOUT_MS",
  "DATABASE_POOL_CONNECTION_TIMEOUT_MS",
  "DATABASE_STATEMENT_TIMEOUT_MS",
  "APP_ORIGIN",
  "AUTH_RATE_LIMIT_SECRET",
  "AUTH_COOKIE_SECURE",
  "AUTH_TRUST_PROXY",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "REPORTING_TIMEZONE",
  "REPORTING_CURRENCY",
] as const;

describe("Phase 2.5 Stage D1 — Application Production Readiness", () => {
  const originalValues: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    originalValues[key] = process.env[key];
  }

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const key of ENV_KEYS) {
      if (originalValues[key] === undefined) {
        delete env[key];
      } else {
        env[key] = originalValues[key];
      }
    }
    resetDatabaseLifecycleForTests();
    vi.restoreAllMocks();
  });

  describe("D1.2 APP_ORIGIN multi-origin resolution", () => {
    it("returns null when APP_ORIGIN is omitted in non-production and handles single & comma-separated origins", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "test";
      delete env.APP_ORIGIN;
      expect(resolveCanonicalAppOrigin()).toBeNull();
      expect(tryResolveAppOrigin()).toBeNull();

      env.APP_ORIGIN = "https://pms.doptortech.com/login";
      expect(resolveCanonicalAppOrigin()).toBe("https://pms.doptortech.com");
      expect(tryResolveAppOrigin()).toBe("https://pms.doptortech.com");

      env.APP_ORIGIN = "https://pms.doptortech.com, https://admin.doptortech.com";
      expect(resolveCanonicalAppOrigin()).toBe("https://pms.doptortech.com");
      expect(tryResolveAppOrigin()).toBe("https://pms.doptortech.com");
    });

    it("rejects malformed or unsupported APP_ORIGIN values and enforces presence in production", () => {
      const env = process.env as Record<string, string | undefined>;
      env.APP_ORIGIN = "not-a-valid-url";
      expect(() => resolveCanonicalAppOrigin()).toThrow(/Invalid APP_ORIGIN/i);
      expect(() => tryResolveAppOrigin()).toThrow(/Invalid APP_ORIGIN/i);

      env.APP_ORIGIN = "ftp://pms.doptortech.com";
      expect(() => resolveCanonicalAppOrigin()).toThrow(/Invalid APP_ORIGIN/i);

      delete env.APP_ORIGIN;
      env.NODE_ENV = "production";
      expect(() => resolveCanonicalAppOrigin({ requiredInProduction: true })).toThrow(
        /APP_ORIGIN is required/i,
      );
    });
  });

  describe("D1.1 Unified env preflight & D1.3 pool configuration", () => {
    it("passes production preflight without failing when optional SMTP is intentionally unconfigured and hides all secrets", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      env.NEXT_PUBLIC_APP_NAME = "DoptorTech PMS";
      env.DATABASE_URL = "postgresql://pms_user:SuperSecretPgPass123!@db.internal:5432/doptortech_pms?sslmode=verify-full";
      env.APP_ORIGIN = "https://pms.doptortech.com,https://portal.doptortech.com";
      env.AUTH_RATE_LIMIT_SECRET = "prod-hmac-secret-minimum-32-characters-long-ok";
      env.AUTH_COOKIE_SECURE = "true";
      env.AUTH_TRUST_PROXY = "true";
      delete env.SMTP_HOST;
      delete env.SMTP_FROM;
      delete env.SMTP_USER;
      delete env.SMTP_PASS;
      env.REPORTING_TIMEZONE = "Asia/Dhaka";
      env.REPORTING_CURRENCY = "USD";

      const report = runEnvPreflight();
      expect(report.ok).toBe(true);
      const serialized = JSON.stringify(report);
      expect(serialized).not.toContain("SuperSecretPgPass123!");
      expect(serialized).not.toContain("prod-hmac-secret-minimum-32-characters-long-ok");

      const smtpCheck = report.checks.find((c) => c.name.includes("SMTP"));
      expect(smtpCheck?.status).toBe("warn");
      expect(smtpCheck?.required).toBe(false);
    });

    it("fails preflight on missing production auth secret, partial SMTP, port 465 TLS mismatch, and sslmode=no-verify", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      env.NEXT_PUBLIC_APP_NAME = "DoptorTech PMS";
      env.DATABASE_URL = "postgresql://postgres:secret@db.internal:5432/doptortech?sslmode=no-verify";
      delete env.APP_ORIGIN;
      delete env.AUTH_RATE_LIMIT_SECRET;
      env.SMTP_HOST = "smtp.hostinger.com";
      env.SMTP_PORT = "465";
      env.SMTP_SECURE = "false";
      env.SMTP_FROM = "DoptorTech PMS <noreply@doptortech.com>";

      const report = runEnvPreflight();
      expect(report.ok).toBe(false);
      expect(report.checks.find((c) => c.name.includes("PostgreSQL Connection"))?.status).toBe(
        "fail",
      );
      expect(report.checks.find((c) => c.name.includes("Authentication"))?.status).toBe("fail");
      expect(report.checks.find((c) => c.name.includes("SMTP"))?.status).toBe("fail");
    });

    it("parses configurable PostgreSQL pool parameters cleanly", () => {
      const env = process.env as Record<string, string | undefined>;
      env.DATABASE_POOL_MAX = "20";
      env.DATABASE_POOL_IDLE_TIMEOUT_MS = "15000";
      env.DATABASE_POOL_CONNECTION_TIMEOUT_MS = "4000";
      env.DATABASE_STATEMENT_TIMEOUT_MS = "12000";

      expect(getDatabasePoolEnv()).toEqual({
        max: 20,
        idleTimeoutMillis: 15_000,
        connectionTimeoutMillis: 4_000,
        statementTimeoutMs: 12_000,
      });
    });

    it("rejects insecure sslmode=no-verify when creating PostgreSQL pools", () => {
      expect(() =>
        createPrismaClient("postgresql://postgres:pass@localhost:5432/db?sslmode=no-verify"),
      ).toThrow(/sslmode=no-verify/i);
    });
  });

  describe("D1.4 Graceful database shutdown", () => {
    it("deduplicates shutdown, marks database shutting down, rejects new client/health checks, and enforces timeout bounds", async () => {
      expect(isDatabaseShuttingDown()).toBe(false);

      const p1 = shutdownDatabase({ timeoutMs: 300, reason: "SIGTERM" });
      const p2 = shutdownDatabase({ timeoutMs: 300, reason: "SIGINT" });
      expect(p1).toBe(p2);
      await Promise.all([p1, p2]);

      expect(isDatabaseShuttingDown()).toBe(true);
      expect(() => getPrismaClient()).toThrow(/shutting down/i);

      const health = await checkDatabaseHealth();
      expect(health).toEqual({
        status: "unavailable",
        reason: "Server is shutting down.",
      });
    });

    it("bounds hung pool/client disconnect cleanly within timeoutMs", async () => {
      const g = globalThis as unknown as {
        prisma?: { $disconnect: () => Promise<void> };
        pgPool?: { end: () => Promise<void> };
      };
      const neverResolvingDisconnect = vi.fn(() => new Promise<void>(() => {}));
      const poolEnd = vi.fn(async () => {});
      g.prisma = { $disconnect: neverResolvingDisconnect };
      g.pgPool = { end: poolEnd };
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      await shutdownDatabase({ timeoutMs: 250, reason: "SIGTERM" });

      expect(neverResolvingDisconnect).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(isDatabaseShuttingDown()).toBe(true);
    });
  });

  describe("D1.5 Structured production error logging", () => {
    it("builds structured JSON logs with timestamp, context, requestId, code and redacts secrets", () => {
      const err = new BadRequestError(
        "Failed connecting to postgresql://admin:VerySecretDbPass@db:5432/app token=tok123 password=pw99 Bearer abc.def.ghi",
      );

      const entry = buildStructuredErrorLogEntry(err, {
        context: "api/test#POST",
        requestId: "req-12345",
        method: "POST",
        path: "/api/test",
      });

      expect(entry.level).toBe("error");
      expect(entry.context).toBe("api/test#POST");
      expect(entry.requestId).toBe("req-12345");
      expect(entry.errorName).toBe("BadRequestError");
      expect(entry.code).toBe("BAD_REQUEST");
      expect(entry.statusCode).toBe(400);
      expect(entry.message).not.toContain("VerySecretDbPass");
      expect(entry.message).not.toContain("tok123");
      expect(entry.message).not.toContain("pw99");
      expect(entry.message).not.toContain("abc.def.ghi");
      expect(entry.message).toContain("[REDACTED]");

      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      logServerError(err, { context: "api/test#POST", requestId: "req-12345" });
      expect(spy).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
      expect(parsed.requestId).toBe("req-12345");
      expect(parsed.code).toBe("BAD_REQUEST");
    });
  });
});
