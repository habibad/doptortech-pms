import net from "node:net";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { sendTransactionalEmail, verifySmtpConnection } from "@/server/email/email.service";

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
              socket.write("550 Mailbox unavailable token=supersecret123\r\n");
            } else {
              messages.push({ mailFrom, rcptTo: [...rcptTo], rawData: dataLines });
              socket.write("250 2.0.0 OK queued for delivery\r\n");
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
          socket.write("250 2.1.0 Originator OK\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          rcptTo.push(line.slice(8).trim());
          socket.write("250 2.1.5 Recipient OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          dataLines = "";
          socket.write("354 Start mail input; end with <CRLF>.<CRLF>\r\n");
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

describe("SMTP Transactional Email Wire Protocol", () => {
  const originalEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
  };

  afterEach(() => {
    process.env.SMTP_HOST = originalEnv.SMTP_HOST;
    process.env.SMTP_PORT = originalEnv.SMTP_PORT;
    process.env.SMTP_SECURE = originalEnv.SMTP_SECURE;
    process.env.SMTP_USER = originalEnv.SMTP_USER;
    process.env.SMTP_PASS = originalEnv.SMTP_PASS;
    process.env.SMTP_FROM = originalEnv.SMTP_FROM;
  });

  afterAll(() => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_SECURE;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
  });

  it("returns configured: false safely when SMTP_HOST is unset", async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;

    const verify = await verifySmtpConnection();
    expect(verify.configured).toBe(false);
    expect(verify.verified).toBe(false);

    const send = await sendTransactionalEmail({
      to: "dev@doptortech.local",
      subject: "Test",
      text: "Hello",
    });
    expect(send.configured).toBe(false);
    expect(send.delivered).toBe(false);
  });

  it("delivers real SMTP email over TCP socket and verifies connection cleanly", async () => {
    const smtp = await startLocalSmtpServer();
    try {
      process.env.SMTP_HOST = "127.0.0.1";
      process.env.SMTP_PORT = String(smtp.port);
      process.env.SMTP_SECURE = "false";
      process.env.SMTP_FROM = "noreply@doptortech.local";
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;

      const verify = await verifySmtpConnection();
      expect(verify.configured).toBe(true);
      expect(verify.verified).toBe(true);

      const res = await sendTransactionalEmail({
        to: "pm@doptortech.local",
        subject: "[DoptorTech PMS] Priority Updated",
        text: "Priority updated to HIGH.",
      });
      expect(res.configured).toBe(true);
      expect(res.delivered).toBe(true);
      expect(res.messageId).toBeTruthy();

      expect(smtp.messages).toHaveLength(1);
      expect(smtp.messages[0]!.rcptTo.join(",")).toContain("pm@doptortech.local");
      expect(smtp.messages[0]!.rawData).toContain("Priority updated to HIGH.");
    } finally {
      await smtp.close();
    }
  });

  it("reports failed delivery cleanly when SMTP relay rejects message", async () => {
    const smtp = await startLocalSmtpServer({ failData: true });
    try {
      process.env.SMTP_HOST = "127.0.0.1";
      process.env.SMTP_PORT = String(smtp.port);
      process.env.SMTP_SECURE = "false";
      process.env.SMTP_FROM = "noreply@doptortech.local";

      const res = await sendTransactionalEmail({
        to: "bounced@doptortech.local",
        subject: "Bounce Test",
        text: "Should capture 550 response",
      });
      expect(res.configured).toBe(true);
      expect(res.delivered).toBe(false);
      expect(res.reason).toContain("550");
    } finally {
      await smtp.close();
    }
  });
});
