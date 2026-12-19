import "dotenv/config";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { requestPasswordReset } from "@/server/auth/auth-service";
import { hashPassword } from "@/server/auth/password";
import { createRateLimitBucketKey } from "@/server/auth/tokens";
import { createPrismaClient } from "@/server/database/prisma-client";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: () => undefined,
  })),
}));

import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { POST as loginPost } from "@/app/api/auth/login/route";

interface CapturedSmtpMessage {
  mailFrom: string;
  rcptTo: string[];
  rawData: string;
}

async function startLocalSmtpServer(options: { failData?: boolean } = {}) {
  const messages: CapturedSmtpMessage[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let mailFrom = "";
    const rcptTo: string[] = [];
    let dataLines = "";

    socket.write("220 localhost DoptorTech Test ESMTP\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (true) {
        const idx = buffer.indexOf("\r\n");
        if (idx === -1) break;
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === ".") {
            inData = false;
            if (options.failData) {
              socket.write("550 Delivery refused secret=smtp-secret-token\r\n");
            } else {
              messages.push({ mailFrom, rcptTo: [...rcptTo], rawData: dataLines });
              socket.write("250 2.0.0 OK queued\r\n");
            }
            dataLines = "";
          } else {
            dataLines += `${line}\r\n`;
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-localhost Hello\r\n250 SIZE 10485760\r\n");
        } else if (upper.startsWith("MAIL FROM:")) {
          mailFrom = line.slice(10).trim();
          socket.write("250 2.1.0 OK\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          rcptTo.push(line.slice(8).trim());
          socket.write("250 2.1.5 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          dataLines = "";
          socket.write("354 End with <CRLF>.<CRLF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  return {
    port,
    messages,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function decodeQuotedPrintable(input: string): string {
  return input
    .replaceAll("=\r\n", "")
    .replaceAll("=\n", "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
}

describe("Stage C Password Reset SMTP Integration", () => {
  const TEST_DOMAIN = "stagec-reset-smtp.doptortech.local";
  const ORIGIN = "http://localhost:3000";
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdBucketKeys: string[] = [];

  const envSnapshot = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    APP_ORIGIN: process.env.APP_ORIGIN,
    AUTH_EXPOSE_DEV_RESET_TOKEN: process.env.AUTH_EXPOSE_DEV_RESET_TOKEN,
    NODE_ENV: process.env.NODE_ENV,
  };

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
    createdBucketKeys.push(
      createRateLimitBucketKey("ip", "127.0.0.1"),
      createRateLimitBucketKey("ip", "untrusted-proxy-peer"),
      createRateLimitBucketKey("fp_ip", "127.0.0.1"),
      createRateLimitBucketKey("fp_ip", "untrusted-proxy-peer"),
    );
  });

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(envSnapshot)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdBucketKeys.length > 0) {
      await prisma.authRateLimit.deleteMany({
        where: { bucketKey: { in: createdBucketKeys } },
      });
    }
    await prisma.$disconnect();
  });

  async function seedUser(password = "ResetTestPass123!") {
    const suffix = randomUUID().slice(0, 8);
    const email = `reset-${suffix}@${TEST_DOMAIN}`;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.DEVELOPER } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const user = await prisma.user.create({
      data: {
        name: `StageC Reset ${suffix}`,
        email,
        passwordHash: await hashPassword(password),
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: "Developer",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
    });
    createdUserIds.push(user.id);
    createdBucketKeys.push(
      createRateLimitBucketKey("email", email),
      createRateLimitBucketKey("email_ip", `${email}|127.0.0.1`),
      createRateLimitBucketKey("email_ip", `${email}|untrusted-proxy-peer`),
      createRateLimitBucketKey("fp_email", email),
    );
    return user;
  }

  it(
    "commits hashed token, sends single-use APP_ORIGIN reset link via SMTP, never stores plaintext token, and completes reset",
    { timeout: 25_000 },
    async () => {
      const smtp = await startLocalSmtpServer();
      const env = process.env as Record<string, string | undefined>;
      env.SMTP_HOST = "127.0.0.1";
      env.SMTP_PORT = String(smtp.port);
      env.SMTP_SECURE = "false";
      env.SMTP_FROM = "noreply@doptortech.example";
      env.APP_ORIGIN = "http://localhost:3000";
      env.AUTH_EXPOSE_DEV_RESET_TOKEN = "false";
      env.NODE_ENV = "test";

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const user = await seedUser("OldPassword123!");

        // Non-existing account gets identical neutral response and zero SMTP dispatches
        const unknownRes = await forgotPasswordPost(
          new Request(`${ORIGIN}/api/auth/forgot-password`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: ORIGIN,
              host: "evil-attacker.example.com",
            },
            body: JSON.stringify({ email: `nonexistent-${randomUUID()}@${TEST_DOMAIN}` }),
          }),
        );
        expect(unknownRes.status).toBe(200);
        expect(smtp.messages).toHaveLength(0);

        const unknownJson = (await unknownRes.json()) as { data: Record<string, unknown> };
        expect(unknownJson.data.devResetToken).toBeUndefined();

        // Active user forgot-password triggers SMTP email containing authoritative APP_ORIGIN link
        const knownRes = await forgotPasswordPost(
          new Request(`${ORIGIN}/api/auth/forgot-password`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: ORIGIN,
              host: "evil-host.example.com",
            },
            body: JSON.stringify({ email: user.email }),
          }),
        );
        expect(knownRes.status).toBe(200);
        expect(knownRes.headers.get("cache-control")).toContain("no-store");

        const knownJson = (await knownRes.json()) as { data: { submitted: boolean; message: string; devResetToken?: string } };
        expect(knownJson.data).toEqual(unknownJson.data);
        expect(knownJson.data.devResetToken).toBeUndefined();

        expect(smtp.messages).toHaveLength(1);
        expect(smtp.messages[0]?.rcptTo[0]).toContain(user.email);

        const decodedBody = decodeQuotedPrintable(smtp.messages[0]!.rawData);
        const linkMatch = decodedBody.match(
          /http:\/\/localhost:3000\/reset-password\?token=([A-Za-z0-9_-]+)/,
        );
        expect(linkMatch).not.toBeNull();
        expect(decodedBody).not.toContain("evil-host.example.com");

        const rawToken = linkMatch![1]!;

        // Plaintext token must NEVER appear in DB tables or logs
        const tokenRow = await prisma.passwordResetToken.findFirstOrThrow({
          where: { userId: user.id, usedAt: null },
        });
        expect(tokenRow.tokenHash).not.toBe(rawToken);
        expect(tokenRow.tokenHash).toHaveLength(64);

        const auditRow = await prisma.auditLog.findFirstOrThrow({
          where: { actorId: user.id, action: "AUTH_PASSWORD_RESET_REQUESTED" },
          orderBy: { createdAt: "desc" },
        });
        expect(JSON.stringify(auditRow)).not.toContain(rawToken);
        expect(warnSpy).not.toHaveBeenCalled();

        // Complete password reset using extracted token
        const resetRes = await resetPasswordPost(
          new Request(`${ORIGIN}/api/auth/reset-password`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ token: rawToken, newPassword: "NewStrongPassword123!" }),
          }),
        );
        expect(resetRes.status).toBe(200);

        // Token cannot be reused
        const reuseRes = await resetPasswordPost(
          new Request(`${ORIGIN}/api/auth/reset-password`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ token: rawToken, newPassword: "AnotherPassword123!" }),
          }),
        );
        expect(reuseRes.status).toBe(400);

        // New password works for login
        const loginRes = await loginPost(
          new Request(`${ORIGIN}/api/auth/login`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ email: user.email, password: "NewStrongPassword123!" }),
          }),
        );
        expect(loginRes.status).toBe(200);
      } finally {
        await smtp.close();
      }
    },
  );

  it(
    "returns neutral success, logs without leaking token/secrets, and invalidates dangling token if SMTP fails",
    { timeout: 20_000 },
    async () => {
      const smtp = await startLocalSmtpServer({ failData: true });
      const env = process.env as Record<string, string | undefined>;
      env.SMTP_HOST = "127.0.0.1";
      env.SMTP_PORT = String(smtp.port);
      env.SMTP_SECURE = "false";
      env.SMTP_FROM = "noreply@doptortech.example";
      env.APP_ORIGIN = "http://localhost:3000";
      env.AUTH_EXPOSE_DEV_RESET_TOKEN = "false";
      env.NODE_ENV = "test";

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const user = await seedUser();
        const res = await requestPasswordReset(prisma, {
          email: user.email,
          ipAddress: "127.0.0.1",
        });

        expect(res.submitted).toBe(true);
        expect(res.devResetToken).toBeUndefined();

        // Dangling undeliverable token was invalidated safely
        const activeTokens = await prisma.passwordResetToken.findMany({
          where: { userId: user.id, usedAt: null },
        });
        expect(activeTokens).toHaveLength(0);

        expect(warnSpy).toHaveBeenCalledTimes(1);
        const logged = String(warnSpy.mock.calls[0]?.[0] ?? "");
        expect(logged).not.toContain(user.email);
        expect(logged).not.toContain("smtp-secret-token");
      } finally {
        await smtp.close();
      }
    },
  );

  it("never sends SMTP email if database transaction fails before commit", async () => {
    const smtp = await startLocalSmtpServer();
    const env = process.env as Record<string, string | undefined>;
    env.SMTP_HOST = "127.0.0.1";
    env.SMTP_PORT = String(smtp.port);
    env.SMTP_SECURE = "false";
    env.SMTP_FROM = "noreply@doptortech.example";
    env.APP_ORIGIN = "http://localhost:3000";
    env.AUTH_EXPOSE_DEV_RESET_TOKEN = "false";

    try {
      const user = await seedUser();
      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("Simulated DB failure"));

      await expect(
        requestPasswordReset(prisma, {
          email: user.email,
          ipAddress: "127.0.0.1",
        }),
      ).rejects.toThrow("Simulated DB failure");

      expect(smtp.messages).toHaveLength(0);
    } finally {
      await smtp.close();
    }
  });
});
