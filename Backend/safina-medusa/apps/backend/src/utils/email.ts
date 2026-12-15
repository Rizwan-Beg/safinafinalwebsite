export const ADMIN_INBOX_EMAIL =
  process.env.ADMIN_NOTIFY_EMAIL ||
  process.env.QUOTE_RECIPIENT_EMAIL ||
  process.env.BREVO_SENDER_EMAIL ||
  "info@safinacarpets.com";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeSafeHttpUrl(url: unknown, fallback = ""): string {
  const raw = String(url ?? "").trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return fallback;
}

export interface SendEmailOptions {
  to: Array<{ email: string; name?: string }>;
  subject: string;
  htmlContent: string;
  replyTo?: { email: string; name?: string };
}

export async function sendBrevoEmail(opts: SendEmailOptions): Promise<{ sent: boolean; error?: string }> {
  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "info@safinacarpets.com";
  const senderName = process.env.BREVO_SENDER_NAME || "Safina Carpets";

  if (!brevoApiKey || brevoApiKey === "ENTER_YOUR_KEY_HERE") {
    console.warn("BREVO_API_KEY is not configured; skipping email:", opts.subject);
    return { sent: false, error: "BREVO_API_KEY not configured" };
  }

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": brevoApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: opts.to,
        ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
        subject: opts.subject,
        htmlContent: opts.htmlContent,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      console.warn(`Brevo email failed (${response.status}):`, text);
      return { sent: false, error: `Brevo returned ${response.status}` };
    }

    return { sent: true };
  } catch (err: any) {
    console.warn("Brevo email error:", err?.message || err);
    return { sent: false, error: err?.message || "Unknown email error" };
  }
}
