import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../modules/chatbot"
import {
  getOrCreateTelegramConversationState,
  notifyAdminNewCustomerMessage,
  setConversationSupportState,
} from "../../../utils/telegram-support"

const CATALOG_SNAPSHOT_TTL_MS = 120_000
let cachedCatalogSnapshot: { products: any[]; ts: number } | null = null

async function getLiveCatalogSnapshot(req: MedusaRequest): Promise<any[] | null> {
  if (cachedCatalogSnapshot && Date.now() - cachedCatalogSnapshot.ts < CATALOG_SNAPSHOT_TTL_MS) {
    return cachedCatalogSnapshot.products
  }
  try {
    const query = req.scope.resolve("query") as any
    const { data: products } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "title",
        "handle",
        "status",
        "description",
        "thumbnail",
        "images.url",
        "metadata",
        "collection.title",
        "variants.id",
        "variants.title",
        "variants.manage_inventory",
        "variants.inventory_quantity",
        "variants.price_set.prices.*",
      ],
      filters: { status: "published" },
    })
    const list = Array.isArray(products) ? products : []
    cachedCatalogSnapshot = { products: list, ts: Date.now() }
    return list
  } catch (err: any) {
    console.warn("[Chatbot] Direct Medusa query.graph catalog fetch failed:", err?.message || err)
    return cachedCatalogSnapshot?.products || null
  }
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const {
    session_id,
    message,
    history,
    is_agent,
    customer_id,
    customer_name,
    image_base64,
    selected_product_id,
    feedback,
    memory_consent,
    clear_room_context,
  } = req.body as any

  if (!session_id || (!message && !image_base64 && !feedback && !clear_room_context)) {
    return res.status(400).json({ error: "session_id and message are required" })
  }

  const effectiveMessage = (message || (image_base64 ? "Please analyze this uploaded image." : "")).trim()
  const persistedUserText = image_base64
    ? `[Image Attached] ${effectiveMessage}`.trim()
    : effectiveMessage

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

  // 2. Save User Message (without raw base64 bloat)
  if (persistedUserText && !feedback?.silent) {
    await chatbotService.createMessages({
      conversation_id: conversation.id,
      sender_type: "user",
      content: persistedUserText,
    })
  }

  // 3. Check Status (AI must NOT reply while human support is active/requested)
  if (conversation.status === "agent_active" || is_agent) {
    try {
      await notifyAdminNewCustomerMessage({
        conversationId: conversation.id,
        sessionId: session_id,
        customerName: conversation.customer_name || customer_name || null,
        message: persistedUserText,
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

  // 4. Forward to Python Agentic Consultant (Bot Active / ai_active)
  const configuredChatbotUrl = process.env.CHATBOT_URL?.replace(/\/$/, "")
  const candidateUrls = configuredChatbotUrl
    ? [configuredChatbotUrl]
    : process.env.NODE_ENV !== "production"
    ? ["http://127.0.0.1:8001"]
    : []

  const incomingPubKey =
    (typeof req.headers["x-publishable-api-key"] === "string"
      ? req.headers["x-publishable-api-key"]
      : "") || process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
  const medusaSelfUrl = `http://127.0.0.1:${process.env.PORT || 9000}`
  const catalogSnapshot = await getLiveCatalogSnapshot(req)

  for (const baseUrl of candidateUrls) {
    try {
      const pythonRes = await fetch(`${baseUrl}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-safina-session-id": String(session_id),
          ...(incomingPubKey ? { "x-publishable-api-key": incomingPubKey } : {}),
        },
        body: JSON.stringify({
          session_id,
          message: effectiveMessage,
          history: (history || []).slice(-10),
          ...(incomingPubKey ? { publishable_key: incomingPubKey } : {}),
          medusa_url: medusaSelfUrl,
          ...(catalogSnapshot ? { catalog_products: catalogSnapshot } : {}),
          ...(image_base64 ? { image_base64 } : {}),
          ...(selected_product_id ? { selected_product_id } : {}),
          ...(feedback ? { feedback } : {}),
          ...(typeof memory_consent === "boolean" ? { memory_consent } : {}),
          ...(clear_room_context ? { clear_room_context: true } : {}),
        }),
        signal: AbortSignal.timeout(35000),
      })

      if (!pythonRes.ok) {
        const errText = await pythonRes.text().catch(() => "")
        throw new Error(`Python backend HTTP ${pythonRes.status}: ${errText}`)
      }

      const data = await pythonRes.json()

      // 5. Save Bot Answer
      if (data.answer && !feedback?.silent) {
        await chatbotService.createMessages({
          conversation_id: conversation.id,
          sender_type: "bot",
          content: data.answer,
        })
      }

      return res.json(data)
    } catch (error: any) {
      console.warn(`Chatbot attempt failed at ${baseUrl}:`, error?.message || error)
    }
  }

  return res.status(503).json({
    error: "Our AI Assistant is temporarily unavailable. Please try again or switch to Agent Support.",
  })
}

export const DELETE = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const sessionId = req.query.session_id as string
  if (!sessionId) {
    return res.status(400).json({ error: "Missing session_id" })
  }
  const configuredChatbotUrl = process.env.CHATBOT_URL?.replace(/\/$/, "")
  const targetBase = configuredChatbotUrl || (process.env.NODE_ENV !== "production" ? "http://127.0.0.1:8001" : "")
  if (targetBase) {
    await fetch(`${targetBase}/memory/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(5000),
    }).catch(() => {})
  }
  return res.json({ cleared: true, session_id: sessionId })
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
