import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../../../modules/chatbot"
import { setConversationSupportState } from "../../../../../utils/telegram-support"

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const conversationId = req.params.id
  const { message } = (req.body || {}) as any

  if (!message || typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required" })
  }

  let conversation: any
  try {
    conversation = await chatbotService.retrieveConversation(conversationId)
  } catch {
    return res.status(404).json({ error: "Conversation not found" })
  }

  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found" })
  }

  if (conversation.status !== "agent_active") {
    await chatbotService.updateConversations({
      id: conversation.id,
      status: "agent_active",
    })
  }

  // Keep Telegram support state in sync so subsequent user messages don't revert to bot_active
  if (conversation.session_id) {
    await setConversationSupportState(
      conversation.id,
      conversation.session_id,
      "human_active"
    ).catch((err) => {
      console.warn("[Admin Chat Reply] Could not sync Telegram support state:", err?.message || err)
    })
  }

  await chatbotService.createMessages({
    conversation_id: conversation.id,
    sender_type: "human_agent",
    content: message.trim().slice(0, 4000),
  })

  return res.json({ success: true })
}
