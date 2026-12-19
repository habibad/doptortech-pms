import "dotenv/config";
import { sendTransactionalEmail, verifySmtpConnection } from "@/server/email/email.service";

function readArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1]?.trim();
}

async function main(): Promise<void> {
  const verification = await verifySmtpConnection();
  console.info("[smtp:verify] Connection check:", {
    configured: verification.configured,
    verified: verification.verified,
    host: verification.host ?? null,
    port: verification.port ?? null,
    message: verification.message,
  });

  if (!verification.verified) {
    process.exitCode = 1;
    return;
  }

  const testMailbox = readArgValue("--to");
  if (!testMailbox) {
    return;
  }

  const delivery = await sendTransactionalEmail({
    to: testMailbox,
    subject: "[DoptorTech PMS] SMTP Configuration Verification",
    text: "This is a controlled SMTP verification test message from DoptorTech PMS.",
  });

  console.info("[smtp:verify] Test mailbox dispatch:", {
    delivered: delivery.delivered,
    messageId: delivery.messageId,
    reason: delivery.reason ?? null,
  });

  if (!delivery.delivered) {
    process.exitCode = 1;
  }
}

void main();
