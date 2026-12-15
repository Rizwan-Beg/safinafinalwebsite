import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { APPOINTMENT_MODULE } from "../../../modules/appointment"
import { sendAppointmentConfirmationEmail } from "../../../utils/brevo"
import { sanitizeSafeHttpUrl } from "../../../utils/email"

const ALLOWED_STATUSES = new Set(["Pending", "Confirmed", "Completed", "Cancelled"])

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const appointmentModuleService = req.scope.resolve(APPOINTMENT_MODULE)
    const results = await appointmentModuleService.listAppointments()
    return res.json({ appointments: results })
  } catch {
    return res.status(500).json({ error: "Failed to load appointments" })
  }
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const appointmentModuleService = req.scope.resolve(APPOINTMENT_MODULE)
  const logger = req.scope.resolve("logger")
  const { id, status, meet_url } = (req.body || {}) as {
    id?: string
    status?: string
    meet_url?: string
  }

  if (!id || typeof id !== "string" || !status || !ALLOWED_STATUSES.has(status)) {
    return res.status(400).json({ error: "Valid appointment id and status are required" })
  }

  let safeMeetUrl: string | undefined
  if (meet_url !== undefined && meet_url !== "") {
    const validated = sanitizeSafeHttpUrl(meet_url, "")
    if (!validated || !validated.startsWith("https://")) {
      return res.status(400).json({ error: "meet_url must be a valid https:// URL" })
    }
    safeMeetUrl = validated
  }

  try {
    const updated = await appointmentModuleService.updateAppointments({
      id,
      status,
    })

    if (status === "Confirmed") {
      try {
        const record = Array.isArray(updated) ? updated[0] : updated
        const appt = record?.email ? record : await appointmentModuleService.retrieveAppointment(id)

        if (appt && appt.email) {
          await sendAppointmentConfirmationEmail(
            {
              customer_name: appt.customer_name || "Valued Customer",
              email: appt.email,
              phone: appt.phone,
              date: appt.date,
              time: appt.time,
              notes: appt.notes,
              meet_url: safeMeetUrl,
            },
            logger
          )
        }
      } catch (err: any) {
        logger.error(`Failed to send appointment confirmation email: ${err?.message || err}`)
      }
    }

    return res.json({ appointment: updated })
  } catch {
    return res.status(404).json({ error: "Appointment not found or update failed" })
  }
}
