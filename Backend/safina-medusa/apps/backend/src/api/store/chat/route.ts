import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../modules/chatbot"
import {
  getOrCreateTelegramConversationState,
  notifyAdminNewCustomerMessage,
  setConversationSupportState,
} from "../../../utils/telegram-support"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const { session_id, message, history, is_agent, customer_id, customer_name } = req.body as any

  if (!session_id || !message) {
    return res.status(400).json({ error: "session_id and message are required" })
  }

  // 1. Fetch or Create Conversation
  const conversations = await chatbotService.listConversations({
    session_id
  })
  
  let conversation = conversations[0]
  let isFirstEnquiry = false
  if (!conversation) {
    isFirstEnquiry = Boolean(is_agent)
    conversation = await chatbotService.createConversations({
      session_id,
      customer_id: customer_id || null,
      customer_name: customer_name || null,
      status: is_agent ? "agent_active" : "bot_active"
    })
  } else if (is_agent && conversation.status !== "agent_active") {
    isFirstEnquiry = true
    conversation = await chatbotService.updateConversations({
      id: conversation.id,
      status: "agent_active",
      ...(customer_name ? { customer_name } : {}),
    })
  } else if (!is_agent && conversation.status === "agent_active") {
    // Check if human support is actively engaged vs resolved
    const tgState = await getOrCreateTelegramConversationState({
      conversationId: conversation.id,
      sessionId: session_id,
    }).catch(() => null)
    if (!tgState || tgState.supportState === "resolved" || tgState.supportState === "ai_active") {
      conversation = await chatbotService.updateConversations({
        id: conversation.id,
        status: "bot_active",
      })
    }
  }

  // 2. Save User Message
  await chatbotService.createMessages({
    conversation_id: conversation.id,
    sender_type: "user",
    content: message,
  })

  // 3. Check Status (AI must NOT reply while human support is active/requested)
  if (conversation.status === "agent_active" || is_agent) {
    try {
      await notifyAdminNewCustomerMessage({
        conversationId: conversation.id,
        sessionId: session_id,
        customerName: conversation.customer_name || customer_name || null,
        message,
        isFirstEnquiry,
      })
    } catch (tgErr) {
      console.warn("[Telegram] Notification failed:", tgErr)
    }

    return res.json({ 
      answer: "Message sent to agent.",
      status: "agent_active"
    })
  }

  // Ensure AI state is recorded
  await setConversationSupportState(conversation.id, session_id, "ai_active").catch(() => {})

  // 4. Forward to Python Bot (Bot Active / ai_active)
  const primaryUrl = (process.env.CHATBOT_URL || "http://127.0.0.1:8001").replace(/\/$/, "")
  const candidateUrls = Array.from(new Set([primaryUrl, "http://127.0.0.1:8001"]))

  for (const baseUrl of candidateUrls) {
    try {
      const pythonRes = await fetch(`${baseUrl}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id,
          message,
          history: (history || []).slice(-10),
        }),
        signal: AbortSignal.timeout(15000),
      })

      if (!pythonRes.ok) {
        const errText = await pythonRes.text().catch(() => "")
        throw new Error(`Python backend HTTP ${pythonRes.status}: ${errText}`)
      }

      const data = await pythonRes.json()

      // 5. Save Bot Answer
      await chatbotService.createMessages({
        conversation_id: conversation.id,
        sender_type: "bot",
        content: data.answer,
      })

      return res.json(data)
    } catch (error: any) {
      console.warn(`Chatbot attempt failed at ${baseUrl}:`, error?.message || error)
    }
  }

  return res.status(503).json({
    error: "Our AI Assistant is temporarily unavailable. Please try again or switch to Agent Support.",
  })
}

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  // Polling endpoint for frontend to get new messages
  const sessionId = req.query.session_id as string
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  
  if (!sessionId) {
    return res.status(400).json({ error: "Missing session_id" })
  }

  const conversations = await chatbotService.listConversations(
    { session_id: sessionId },
    { relations: ["messages"] }
  )

  const conversation = conversations[0]
  if (!conversation) {
    return res.json({ messages: [] })
  }

  return res.json({ messages: conversation.messages })
}
