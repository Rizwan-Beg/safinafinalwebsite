import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../modules/chatbot"
import {
  isDuplicateInboundEvent,
  listRecentActiveConversations,
  normalizePhoneDigits,
  recordAdminInboundTimestamp,
  resolveAndLogAdminReply,
  sendAdminText,
  updateDeliveryStatus,
  verifyWhatsAppSignature,
} from "../../../utils/whatsapp-cloud"

/**
 * GET /webhooks/whatsapp
 * Meta Cloud API Webhook Verification
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const mode = req.query["hub.mode"] as string
  const token = req.query["hub.verify_token"] as string
  const challenge = req.query["hub.challenge"] as string

  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim()
  if (!verifyToken) {
    console.error("WHATSAPP_WEBHOOK_VERIFY_TOKEN is not set.")
    return res.status(500).send("Webhook verify token not configured")
  }

  if (mode === "subscribe" && token === verifyToken) {
    console.info("WhatsApp webhook verified successfully.")
    return res.status(200).send(challenge || "")
  }

  console.warn("WhatsApp webhook verification failed: token mismatch.")
  return res.status(403).send("Forbidden")
}

/**
 * POST /webhooks/whatsapp
 * Receives inbound WhatsApp messages (admin replies) and delivery status updates
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const signature = req.headers["x-hub-signature-256"] as string | undefined
  const rawBody = (req as any).rawBody

  if (!verifyWhatsAppSignature(rawBody, signature)) {
    console.warn("WhatsApp webhook rejected: invalid X-Hub-Signature-256")
    return res.status(401).json({ error: "Invalid webhook signature" })
  }

  const body = (req.body || {}) as any
  if (body.object !== "whatsapp_business_account") {
    return res.status(200).json({ received: true })
  }

  const chatbotService = req.scope.resolve(CHATBOT_MODULE) as any
  const configuredAdminDigits = normalizePhoneDigits(process.env.WHATSAPP_ADMIN_NUMBER)

  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      const value = change?.value || {}
      const msgCount = Array.isArray(value.messages) ? value.messages.length : 0
      const statusCount = Array.isArray(value.statuses) ? value.statuses.length : 0
      const msgTypes = Array.isArray(value.messages)
        ? value.messages.map((m: any) => m?.type || "unknown").join(",")
        : "none"
      console.info(
        `[WhatsApp Webhook] Received field=${change?.field || "unknown"}, messages=${msgCount} (${msgTypes}), statuses=${statusCount}`
      )

      // 1. Handle delivery status updates (sent / delivered / read / failed)
      for (const st of value.statuses || []) {
        try {
          const errMsg = st.errors?.[0]?.message || st.errors?.[0]?.title
          await updateDeliveryStatus(st.id, st.status, errMsg)
        } catch (err) {
          console.warn("WhatsApp status update error:", err)
        }
      }

      // 2. Handle inbound WhatsApp messages from admin
      for (const msg of value.messages || []) {
        try {
          const waMessageId = msg.id as string
          const fromDigits = normalizePhoneDigits(msg.from)

          if (await isDuplicateInboundEvent(waMessageId)) {
            continue
          }

          // Track 24-hour customer service window whenever admin messages us
          if (fromDigits) {
            await recordAdminInboundTimestamp(fromDigits)
          }

          // Security: Only accept reply commands from the designated admin WhatsApp number
          if (
            configuredAdminDigits &&
            !configuredAdminDigits.includes("X") &&
            fromDigits !== configuredAdminDigits
          ) {
            console.warn(`Ignored WhatsApp message from unauthorized number: ${fromDigits}`)
            continue
          }

          if (msg.type !== "text" || !msg.text?.body) {
            await sendAdminText(
              fromDigits,
              "Please send a text reply in the format:\nREPLY <ID> <message>"
            )
            continue
          }

          const rawText = String(msg.text.body).trim()
          const upper = rawText.toUpperCase()

          // Utility commands: LIST / HELP
          if (upper === "LIST" || upper === "ACTIVE") {
            const recent = await listRecentActiveConversations(8)
            const summary =
              recent.length === 0
                ? "No active support conversations yet."
                : "Recent Conversations:\n" +
                  recent
                    .map((c) => `• #${c.shortCode} — ${c.customerName || "Website Guest"}`)
                    .join("\n") +
                  "\n\nReply with: REPLY <ID> <message>"
            await sendAdminText(fromDigits, summary)
            continue
          }

          if (upper === "HELP") {
            await sendAdminText(
              fromDigits,
              "Safina Support Commands:\n• REPLY <ID> <message> — reply to a customer\n• Swipe-reply on any alert — reply without typing the ID\n• LIST — show recent conversations"
            )
            continue
          }

          const resolved = await resolveAndLogAdminReply({
            waMessageId,
            fromDigits,
            text: rawText,
            contextWaMessageId: msg.context?.id,
          })

          if (!resolved.ok || !resolved.conversationId || !resolved.replyText) {
            await sendAdminText(fromDigits, resolved.errorReply || "Could not process reply.")
            continue
          }

          // Inject human_agent message into the exact website conversation
          await chatbotService.createMessages({
            conversation_id: resolved.conversationId,
            sender_type: "human_agent",
            content: resolved.replyText,
          })

          await chatbotService
            .updateConversations({
              id: resolved.conversationId,
              status: "agent_active",
            })
            .catch(() => {})

          await sendAdminText(
            fromDigits,
            `✓ Sent to #${resolved.shortCode}`,
            resolved.conversationId
          )
        } catch (err) {
          console.error("WhatsApp inbound message processing error:", err)
        }
      }
    }
  }

  return res.status(200).json({ received: true })
}
