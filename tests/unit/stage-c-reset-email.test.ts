import { afterEach, describe, expect, it } from "vitest";
import {
  buildPasswordResetEmailContent,
  buildPasswordResetUrl,
  resolveAuthoritativeAppOrigin,
} from "@/server/auth/password-reset-email";

describe("Stage C Password Reset Email & Origin Helpers", () => {
  const originalAppOrigin = process.env.APP_ORIGIN;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAppName = process.env.NEXT_PUBLIC_APP_NAME;
  const originalRateLimitSecret = process.env.AUTH_RATE_LIMIT_SECRET;

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    if (originalAppOrigin === undefined) {
      delete env.APP_ORIGIN;
    } else {
      env.APP_ORIGIN = originalAppOrigin;
    }
    if (originalNodeEnv === undefined) {
      delete env.NODE_ENV;
    } else {
      env.NODE_ENV = originalNodeEnv;
    }
    if (originalAppName === undefined) {
      delete env.NEXT_PUBLIC_APP_NAME;
    } else {
      env.NEXT_PUBLIC_APP_NAME = originalAppName;
    }
    if (originalRateLimitSecret === undefined) {
      delete env.AUTH_RATE_LIMIT_SECRET;
    } else {
      env.AUTH_RATE_LIMIT_SECRET = originalRateLimitSecret;
    }
  });

  it("uses configured APP_ORIGIN exclusively and rejects missing APP_ORIGIN in production", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.AUTH_RATE_LIMIT_SECRET = "test-rate-limit-secret-min-32-chars-ok";
    delete env.APP_ORIGIN;

    expect(() => resolveAuthoritativeAppOrigin()).toThrow(/APP_ORIGIN/i);

    env.APP_ORIGIN = "https://pms.doptortech.example,https://admin.doptortech.example";
    expect(resolveAuthoritativeAppOrigin()).toBe("https://pms.doptortech.example");
  });

  it("falls back to http://localhost:3000 in non-production when APP_ORIGIN is omitted", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "test";
    delete env.APP_ORIGIN;

    expect(resolveAuthoritativeAppOrigin()).toBe("http://localhost:3000");
  });

  it("constructs /reset-password URL safely with encoded token parameter", () => {
    const url = buildPasswordResetUrl("abc+123/xyz=", "https://pms.doptortech.example");
    const parsed = new URL(url);
    expect(parsed.origin).toBe("https://pms.doptortech.example");
    expect(parsed.pathname).toBe("/reset-password");
    expect(parsed.searchParams.get("token")).toBe("abc+123/xyz=");
  });

  it("generates escaped HTML and clear plaintext reset email with TTL and security notice", () => {
    const content = buildPasswordResetEmailContent({
      recipientName: '<script>alert("xss")</script> Anik',
      resetUrl: "https://pms.doptortech.example/reset-password?token=tok123&a=1",
      ttlMinutes: 30,
      appName: "DoptorTech <PMS>",
    });

    expect(content.subject).toBe("[DoptorTech <PMS>] Reset Your Password");
    expect(content.text).toContain("https://pms.doptortech.example/reset-password?token=tok123&a=1");
    expect(content.text).toContain("30 minutes");
    expect(content.text).toContain("If you did not request a password reset");

    expect(content.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; Anik");
    expect(content.html).not.toContain("<script>");
    expect(content.html).toContain("href=\"https://pms.doptortech.example/reset-password?token=tok123&amp;a=1\"");
    expect(content.html).toContain("30 minutes");
  });
});
