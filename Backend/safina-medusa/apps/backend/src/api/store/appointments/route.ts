import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { APPOINTMENT_MODULE } from "../../../modules/appointment"
import { ADMIN_INBOX_EMAIL, escapeHtml, sendBrevoEmail } from "../../../utils/email"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const body = req.body as {
    customer_name?: string
    email?: string
    phone?: string
    date?: string
    time?: string
    notes?: string
  }

  const name = body?.customer_name?.trim() || ""
  const email = body?.email?.trim() || ""
  const phone = body?.phone?.trim() || ""
  const date = body?.date?.trim() || ""
  const time = body?.time?.trim() || ""
  const notes = body?.notes?.trim() || ""

  if (!name || !email || !phone || !date || !time) {
    return res.status(400).json({ error: "Name, email, phone, date, and time are required." })
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please provide a valid email address." })
  }

  const appointmentModuleService = req.scope.resolve(APPOINTMENT_MODULE)

  const result = await appointmentModuleService.createAppointments({
    customer_name: name.slice(0, 120),
    email: email.slice(0, 160),
    phone: phone.slice(0, 32),
    date: date.slice(0, 32),
    time: time.slice(0, 32),
    notes: notes ? notes.slice(0, 1000) : undefined,
    status: "Pending",
  })

  // Notify rizwan.beg2004@gmail.com about the new rug consultation booking
  await sendBrevoEmail({
    to: [{ email: ADMIN_INBOX_EMAIL, name: "Safina Carpets Concierge" }],
    replyTo: { email, name },
    subject: `[Safina Carpets] New Rug Consultation: ${name} (${date} at ${time})`,
    htmlContent: `
      <div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
        <h2 style="color:#7A0C13;margin-top:0;">New Rug Consultation Booking</h2>
        <p><strong>Client Name:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Phone / WhatsApp:</strong> ${escapeHtml(phone)}</p>
        <p><strong>Preferred Date:</strong> ${escapeHtml(date)}</p>
        <p><strong>Preferred Time:</strong> ${escapeHtml(time)}</p>
        ${notes ? `<p><strong>Notes:</strong><br/>${escapeHtml(notes).replace(/\n/g, "<br/>")}</p>` : ""}
      </div>
    `,
  })

  // Send booking confirmation to the client (non-blocking)
  sendBrevoEmail({
    to: [{ email, name }],
    subject: `Consultation Request Received (${date} at ${time}) — Safina Carpets`,
    htmlContent: `
      <div style="font-family:Georgia,serif;max-width:600px;padding:24px;border:1px solid #e5e5e5;">
        <h2 style="color:#7A0C13;margin-top:0;">Consultation Confirmed</h2>
        <p>Dear ${escapeHtml(name)},</p>
        <p>Thank you for booking a private rug consultation with Safina Carpets.</p>
        <p><strong>Date:</strong> ${escapeHtml(date)}<br/><strong>Time:</strong> ${escapeHtml(time)}</p>
        <p>Our specialist will reach out to you on ${escapeHtml(phone)} prior to your session.</p>
        <p style="color:#555;font-size:13px;">Warm regards,<br/>Safina Carpets Atelier</p>
      </div>
    `,
  }).catch(() => {})

  res.json({ appointment: result })
}
