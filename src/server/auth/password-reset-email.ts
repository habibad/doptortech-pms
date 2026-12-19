import "server-only";
import { getAuthEnv, getPublicEnv } from "@/lib/env.server";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Resolves the authoritative base origin strictly from validated `APP_ORIGIN` configuration.
 * Never trusts arbitrary request `Host` or forwarding headers when constructing password-reset links.
 */
export function resolveAuthoritativeAppOrigin(): string {
  const authEnv = getAuthEnv();
  const configured = authEnv.allowedOrigins[0];
  if (configured) {
    return configured;
  }
  if (authEnv.nodeEnv === "production") {
    throw new Error("APP_ORIGIN is mandatory in production to build password reset links.");
  }
  return "http://localhost:3000";
}

export function buildPasswordResetUrl(rawToken: string, origin = resolveAuthoritativeAppOrigin()): string {
  const url = new URL("/reset-password", origin);
  url.searchParams.set("token", rawToken);
  return url.toString();
}

export function buildPasswordResetEmailContent(params: {
  recipientName: string;
  resetUrl: string;
  ttlMinutes: number;
  appName?: string;
}): { subject: string; text: string; html: string } {
  let appName = params.appName;
  if (!appName) {
    try {
      appName = getPublicEnv().NEXT_PUBLIC_APP_NAME;
    } catch {
      appName = "DoptorTech PMS";
    }
  }

  const safeName = params.recipientName.trim() || "Team Member";
  const subject = `[${appName}] Reset Your Password`;

  const text = [
    `Hello ${safeName},`,
    "",
    `A password reset was requested for your ${appName} account.`,
    "Use the single-use link below to choose a new password:",
    params.resetUrl,
    "",
    `This link expires in ${params.ttlMinutes} minutes and can only be used once.`,
    "",
    "Security notice: If you did not request a password reset, you can safely ignore this email—your existing password remains unchanged.",
    "",
    `— ${appName}`,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.55; max-width: 560px; margin: 0 auto;">
      <h2 style="font-size: 18px; margin-bottom: 12px;">${escapeHtml(appName)} — Password Reset</h2>
      <p>Hello ${escapeHtml(safeName)},</p>
      <p>A password reset was requested for your ${escapeHtml(appName)} account. Click the button below to set a new password:</p>
      <p style="margin: 22px 0;">
        <a href="${escapeHtml(params.resetUrl)}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">Or copy this single-use link into your browser:<br />
        <span style="word-break: break-all;">${escapeHtml(params.resetUrl)}</span>
      </p>
      <p style="font-size: 13px; color: #475569;">
        This link expires in <strong>${params.ttlMinutes} minutes</strong> and becomes invalid immediately once used.
      </p>
      <p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-top: 20px;">
        Security notice: If you did not request this password reset, please ignore this email. Your existing password will remain unchanged.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}
