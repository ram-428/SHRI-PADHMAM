import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outgoing email over SMTP (Brevo relay or any SMTP server), configured with
 * SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM in .env.local.
 * When SMTP is not configured, mail is not sent and callers fall back
 * (the admin is shown the temporary password, reset links go to the server log).
 */

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const globalForMail = globalThis as unknown as { __mailTransport?: Transporter; __mailKey?: string };

/** `.env` values sometimes pick up a stray space around `=`, which Brevo rejects. */
function mailEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function mailConfigured(): boolean {
  return Boolean(mailEnv("SMTP_HOST") && mailEnv("SMTP_USER") && mailEnv("SMTP_PASS") && mailEnv("MAIL_FROM"));
}

function transport(): Transporter {
  const host = mailEnv("SMTP_HOST");
  const user = mailEnv("SMTP_USER");
  const pass = mailEnv("SMTP_PASS");
  const port = Number(mailEnv("SMTP_PORT") || 587);
  const key = `${host}:${port}:${user}`;
  if (!globalForMail.__mailTransport || globalForMail.__mailKey !== key) {
    globalForMail.__mailTransport = nodemailer.createTransport({
      host,
      port,
      // Port 465 uses TLS from the start; 587 upgrades with STARTTLS.
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
    });
    globalForMail.__mailKey = key;
  }
  return globalForMail.__mailTransport;
}

/** Sends one email. Returns true when the SMTP server accepted it; never throws. */
export async function sendMail(message: MailMessage): Promise<boolean> {
  if (!mailConfigured()) {
    console.warn(`[mail] SMTP is not configured — not sent to ${message.to}: ${message.subject}`);
    return false;
  }
  try {
    await transport().sendMail({ from: mailEnv("MAIL_FROM"), ...message });
    return true;
  } catch (error) {
    console.error(`[mail] Sending to ${message.to} failed:`, error instanceof Error ? error.message : error);
    return false;
  }
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Simple branded HTML layout shared by all emails. */
export function emailLayout(title: string, paragraphs: string[], button?: { label: string; href: string }, note?: string): string {
  const app = esc(process.env.NEXT_PUBLIC_APP_NAME || "Shri Padhmam ERP");
  return `<!doctype html><html><body style="margin:0;background:#f4f6f9;font-family:Segoe UI,Arial,sans-serif;color:#1d2a3a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e3e8ef;border-radius:12px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 28px 8px;font-size:13px;font-weight:700;letter-spacing:.06em;color:#2563eb;text-transform:uppercase">${app}</td></tr>
<tr><td style="padding:0 28px;font-size:20px;font-weight:700">${esc(title)}</td></tr>
<tr><td style="padding:12px 28px 4px;font-size:14px;line-height:1.6">${paragraphs.map((p) => `<p style="margin:0 0 12px">${p}</p>`).join("")}</td></tr>
${button ? `<tr><td style="padding:4px 28px 20px"><a href="${esc(button.href)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:8px">${esc(button.label)}</a></td></tr>` : ""}
${note ? `<tr><td style="padding:0 28px 24px;font-size:12px;color:#66758a;line-height:1.5">${note}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

export { esc as escapeHtml };
