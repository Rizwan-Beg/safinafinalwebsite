import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../../modules/chatbot"
import { setConversationSupportState } from "../../../../utils/telegram-support"

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const actorId = ((req as any).auth_context?.actor_id as string | undefined) || null
  const { session_id, customer_name } = (req.body || {}) as any

  if (!session_id || typeof session_id !== "string" || !SESSION_ID_RE.test(session_id)) {
    return res.status(400).json({ error: "A valid session_id is required" })
  }

  const safeName =
    typeof customer_name === "string" ? customer_name.trim().slice(0, 120) : null

  const conversations = await chatbotService.listConversations({ session_id })

  let conversation = conversations[0]
  if (conversation?.customer_id && conversation.customer_id !== actorId) {
    return res.status(403).json({ error: "You do not have permission to modify this conversation" })
  }

  if (!conversation) {
    conversation = await chatbotService.createConversations({
      session_id,
      customer_id: actorId,
      customer_name: safeName,
      status: "agent_active",
    })
  } else {
    await chatbotService.updateConversations({
      id: conversation.id,
      status: "agent_active",
      ...(!conversation.customer_id && actorId ? { customer_id: actorId } : {}),
      ...(safeName ? { customer_name: safeName } : {}),
    })
  }

  await setConversationSupportState(
    conversation.id,
    session_id,
    "human_requested"
  ).catch((err) => {
    console.warn("[Telegram] Could not update handoff state:", err)
  })

  return res.json({ success: true, status: "agent_active" })
}
