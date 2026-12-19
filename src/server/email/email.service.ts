import "server-only";
import nodemailer from "nodemailer";
import { getSmtpEnv } from "@/lib/env.server";

export interface SendTransactionalEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface TransactionalEmailResult {
  configured: boolean;
  delivered: boolean;
  messageId: string | null;
  reason?: string;
}

export interface SmtpVerificationResult {
  configured: boolean;
  verified: boolean;
  host?: string;
  port?: number;
  message: string;
}

function scrubSmtpError(raw: unknown): string {
  const message = raw instanceof Error ? raw.message : "SMTP operation failed.";
  const scrubbed = message
    .replace(/(password|pass|secret|token|user|auth)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return (scrubbed || "SMTP operation failed.").slice(0, 300);
}

function buildTransporter() {
  const smtp = getSmtpEnv();
  if (!smtp.configured || !smtp.host || !smtp.from) {
    return null;
  }

  return {
    smtp,
    transporter: nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      ...(smtp.user && smtp.pass
        ? {
            auth: {
              user: smtp.user,
              pass: smtp.pass,
            },
          }
        : {}),
      tls: {
        minVersion: "TLSv1.2",
      },
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 10_000,
    }),
  };
}

/**
 * Verifies SMTP server connectivity when SMTP_HOST and SMTP_FROM are configured.
 * Never logs credentials or claims verification when SMTP is unconfigured.
 */
export async function verifySmtpConnection(): Promise<SmtpVerificationResult> {
  const built = buildTransporter();
  if (!built) {
    return {
      configured: false,
      verified: false,
      message: "SMTP transport is not configured (SMTP_HOST / SMTP_FROM unset).",
    };
  }

  try {
    await built.transporter.verify();
    return {
      configured: true,
      verified: true,
      host: built.smtp.host,
      port: built.smtp.port,
      message: "SMTP connection verified successfully.",
    };
  } catch (error) {
    return {
      configured: true,
      verified: false,
      host: built.smtp.host,
      port: built.smtp.port,
      message: scrubSmtpError(error),
    };
  }
}

/**
 * Dispatches a transactional email over configured SMTP.
 * When SMTP is not configured, returns `configured: false, delivered: false` cleanly
 * without falsely reporting delivery success.
 */
export async function sendTransactionalEmail(
  input: SendTransactionalEmailInput,
): Promise<TransactionalEmailResult> {
  const built = buildTransporter();
  if (!built) {
    return {
      configured: false,
      delivered: false,
      messageId: null,
      reason: "SMTP transport is not configured; outbound email was skipped.",
    };
  }

  try {
    const info = await built.transporter.sendMail({
      from: built.smtp.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return {
      configured: true,
      delivered: true,
      messageId: info.messageId ?? null,
    };
  } catch (error) {
    return {
      configured: true,
      delivered: false,
      messageId: null,
      reason: scrubSmtpError(error),
    };
  }
}
