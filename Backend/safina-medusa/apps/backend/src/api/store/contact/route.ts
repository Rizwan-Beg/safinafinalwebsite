import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { LEAD_MODULE } from "../../../modules/lead";
import { ADMIN_INBOX_EMAIL, escapeHtml, sendBrevoEmail } from "../../../utils/email";

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { type = "contact", name = "", email = "", phone = "", message = "" } = (req.body || {}) as {
    type?: "contact" | "newsletter";
    name?: string;
    email?: string;
    phone?: string;
    message?: string;
  };

  if (type !== "contact" && type !== "newsletter") {
    return res.status(400).json({ error: "Invalid submission type." });
  }

  const trimmedEmail = String(email || "").trim().slice(0, 160);
  const trimmedName = String(name || "").trim().slice(0, 120);
  const trimmedPhone = String(phone || "").trim().slice(0, 32);
  const trimmedMessage = String(message || "").trim().slice(0, 3000);

  if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return res.status(400).json({ error: "Please provide a valid email address." });
  }

  if (type === "contact" && (!trimmedName || !trimmedMessage)) {
    return res.status(400).json({ error: "Name and message are required." });
  }

  // Persist lead/newsletter in PostgreSQL
  try {
    const leadService = req.scope.resolve(LEAD_MODULE) as any;
    await leadService.createLeadSubmissions({
      type: type === "newsletter" ? "newsletter" : "contact",
      status: "New",
      name: trimmedName || null,
      email: trimmedEmail,
      phone: trimmedPhone || null,
      subject: type === "newsletter" ? "Newsletter Subscription" : "Website Enquiry",
      message: trimmedMessage || null,
      payload: null,
    });
  } catch (e) {
    console.error("Failed to persist lead submission:", e);
  }

  const subject =
    type === "newsletter"
      ? `[Safina Carpets] New Newsletter Subscriber: ${trimmedEmail}`
      : `[Safina Carpets] New Website Enquiry from ${trimmedName.slice(0, 80)}`;

  const htmlContent =
    type === "newsletter"
      ? `<div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
           <h2 style="color:#7A0C13;margin-top:0;">Safina Carpets — Newsletter Subscription</h2>
           <p>A new visitor subscribed to the Safina Carpets newsletter:</p>
           <p><strong>Email:</strong> ${escapeHtml(trimmedEmail)}</p>
         </div>`
      : `<div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
           <h2 style="color:#7A0C13;margin-top:0;">Safina Carpets — Client Enquiry</h2>
           <p><strong>Name:</strong> ${escapeHtml(trimmedName)}</p>
           <p><strong>Email:</strong> ${escapeHtml(trimmedEmail)}</p>
           ${trimmedPhone ? `<p><strong>Phone:</strong> ${escapeHtml(trimmedPhone)}</p>` : ""}
           <p><strong>Message:</strong><br/>${escapeHtml(trimmedMessage).replace(/\n/g, "<br/>")}</p>
         </div>`;

  const adminResult = await sendBrevoEmail({
    to: [{ email: ADMIN_INBOX_EMAIL, name: "Safina Carpets Concierge" }],
    replyTo: { email: trimmedEmail, name: trimmedName || trimmedEmail },
    subject,
    htmlContent,
  });

  // Send polite confirmation to the customer/subscriber (non-blocking)
  const customerSubject =
    type === "newsletter"
      ? "Welcome to Safina Carpets"
      : "We received your enquiry — Safina Carpets";
  const customerHtml =
    type === "newsletter"
      ? `<div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
           <h2 style="color:#7A0C13;margin-top:0;">Welcome to Safina Carpets</h2>
           <p>Thank you for subscribing to our private atelier journal and collection previews.</p>
           <p style="color:#555;font-size:13px;">Warm regards,<br/>Safina Carpets Atelier</p>
         </div>`
      : `<div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
           <h2 style="color:#7A0C13;margin-top:0;">Thank You, ${escapeHtml(trimmedName)}</h2>
           <p>We have received your message and our rug specialist will respond shortly.</p>
           <p style="color:#555;font-size:13px;">Warm regards,<br/>Safina Carpets Concierge</p>
         </div>`;

  sendBrevoEmail({
    to: [{ email: trimmedEmail, name: trimmedName || trimmedEmail }],
    subject: customerSubject,
    htmlContent: customerHtml,
  }).catch(() => {});

  return res.json({ success: true, saved: true, emailSent: adminResult.sent });
};
