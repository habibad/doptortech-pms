import { afterEach, describe, expect, it } from "vitest";
import { getAuthEnv } from "@/lib/env";
import { ForbiddenError } from "@/lib/errors";
import { redactAuditMetadata } from "@/server/auth/audit";
import { buildSessionCookieOptions } from "@/server/auth/cookies";
import { assertValidMutationOrigin, extractClientIp } from "@/server/auth/origin";
import {
  createRateLimitBucketKey,
  generateOpaqueToken,
  hashOpaqueToken,
} from "@/server/auth/tokens";

describe("token crypto, redaction, auth env, and origin CSRF protection", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("generates opaque CSPRNG tokens hashed deterministically with SHA-256", () => {
    const first = generateOpaqueToken();
    const second = generateOpaqueToken();

    expect(first.rawToken).not.toBe(second.rawToken);
    expect(first.rawToken).not.toBe(first.tokenHash);
    expect(first.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashOpaqueToken(first.rawToken)).toBe(first.tokenHash);
  });

  it("derives keyed HMAC rate-limit buckets without leaking raw email or IP", () => {
    process.env.AUTH_RATE_LIMIT_SECRET = "unit-test-hmac-secret-at-least-16";
    const key = createRateLimitBucketKey("email_ip", "alice@doptortech.com|203.0.113.10");

    expect(key).toMatch(/^email_ip:[a-f0-9]{64}$/);
    expect(key).not.toContain("alice@doptortech.com");
    expect(key).not.toContain("203.0.113.10");
  });

  it("recursively redacts secret keys from audit metadata", () => {
    const cleaned = redactAuditMetadata({
      sessionId: "abc",
      password: "Password123",
      nested: {
        tokenHash: "secret-hash",
        resetToken: "raw-reset",
        cookieHeader: "doptortech_session=xyz",
        safeField: "kept",
      },
    }) as Record<string, unknown>;

    expect(cleaned.sessionId).toBe("abc");
    expect(cleaned.password).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).tokenHash).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).resetToken).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).cookieHeader).toBe("[REDACTED]");
    expect((cleaned.nested as Record<string, unknown>).safeField).toBe("kept");
  });

  it("never exposes dev reset tokens or insecure cookies by default in production and enforces mandatory prod secrets", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      APP_ORIGIN: "https://pms.doptortech.com",
      AUTH_RATE_LIMIT_SECRET: "a".repeat(48),
      AUTH_EXPOSE_DEV_RESET_TOKEN: "true",
    };
    delete process.env.AUTH_COOKIE_NAME;
    delete process.env.AUTH_COOKIE_SECURE;

    const authEnv = getAuthEnv();
    expect(authEnv.exposeDevResetToken).toBe(false);
    expect(authEnv.cookieSecure).toBe(true);
    expect(authEnv.cookieName).toBe("__Host-doptortech_session");
    expect(authEnv.trustProxy).toBe(false);

    // Missing APP_ORIGIN in production throws
    process.env.APP_ORIGIN = "";
    expect(() => getAuthEnv()).toThrow(/APP_ORIGIN/);
    process.env.APP_ORIGIN = "https://pms.doptortech.com";

    // Missing or short AUTH_RATE_LIMIT_SECRET in production throws
    process.env.AUTH_RATE_LIMIT_SECRET = "too-short-secret";
    expect(() => getAuthEnv()).toThrow(/AUTH_RATE_LIMIT_SECRET/);
    delete process.env.AUTH_RATE_LIMIT_SECRET;
    expect(() => getAuthEnv()).toThrow(/AUTH_RATE_LIMIT_SECRET/);

    // __Host- cookie with AUTH_COOKIE_SECURE=false throws (both in env & cookie options)
    process.env = {
      ...originalEnv,
      NODE_ENV: "development",
      AUTH_COOKIE_NAME: "__Host-bad",
      AUTH_COOKIE_SECURE: "false",
    };
    expect(() => getAuthEnv()).toThrow(/__Host-/);
    expect(() => buildSessionCookieOptions()).toThrow(/__Host-/);
  });

  it("ignores forged forwarding headers when AUTH_TRUST_PROXY=false and extracts rightmost hop when enabled", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      APP_ORIGIN: "https://pms.doptortech.com",
      AUTH_RATE_LIMIT_SECRET: "b".repeat(48),
      AUTH_TRUST_PROXY: "false",
    };

    const spoofedReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        "x-forwarded-for": "1.2.3.4, 5.6.7.8",
        "x-real-ip": "9.9.9.9",
      },
    });
    expect(extractClientIp(spoofedReq)).toBe("untrusted-proxy-peer");

    process.env.AUTH_TRUST_PROXY = "true";
    process.env.AUTH_TRUSTED_PROXY_HOPS = "1";
    const proxiedReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        "x-forwarded-for": "198.51.100.99, 203.0.113.45",
      },
    });
    expect(extractClientIp(proxiedReq)).toBe("203.0.113.45");

    process.env.AUTH_TRUSTED_PROXY_HOPS = "2";
    const multiHopReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        "x-forwarded-for": "198.51.100.99, 203.0.113.45, 10.0.0.1",
      },
    });
    expect(extractClientIp(multiHopReq)).toBe("203.0.113.45");
  });

  it("accepts valid same-origin requests and blocks invalid, null, or cross-site origins", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      APP_ORIGIN: "https://pms.doptortech.com",
      AUTH_RATE_LIMIT_SECRET: "c".repeat(48),
    };

    const validReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://pms.doptortech.com",
        host: "pms.doptortech.com",
      },
    });
    expect(() => assertValidMutationOrigin(validReq)).not.toThrow();

    const evilOriginReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://evil.attacker.example",
        host: "pms.doptortech.com",
      },
    });
    expect(() => assertValidMutationOrigin(evilOriginReq)).toThrow(ForbiddenError);

    const nullOriginReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        origin: "null",
        host: "pms.doptortech.com",
      },
    });
    expect(() => assertValidMutationOrigin(nullOriginReq)).toThrow(ForbiddenError);

    const crossSiteFetchReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        host: "pms.doptortech.com",
      },
    });
    expect(() => assertValidMutationOrigin(crossSiteFetchReq)).toThrow(ForbiddenError);

    const missingOriginProdReq = new Request("https://pms.doptortech.com/api/auth/login", {
      method: "POST",
      headers: {
        host: "pms.doptortech.com",
      },
    });
    expect(() => assertValidMutationOrigin(missingOriginProdReq)).toThrow(ForbiddenError);
  });

  it("allows headerless POSTs in local development/test unless sec-fetch-site is cross-site, while rejecting bad referers", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_ORIGIN: "http://localhost:3000",
    };

    const devNoOriginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
    });
    expect(() => assertValidMutationOrigin(devNoOriginReq)).not.toThrow();

    const badRefererReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        referer: "https://evil.example/phish",
      },
    });
    expect(() => assertValidMutationOrigin(badRefererReq)).toThrow(ForbiddenError);
  });
});
