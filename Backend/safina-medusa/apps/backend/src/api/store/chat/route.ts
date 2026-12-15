import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../modules/chatbot"
import {
  getOrCreateTelegramConversationState,
  notifyAdminNewCustomerMessage,
  setConversationSupportState,
} from "../../../utils/telegram-support"

const CATALOG_SNAPSHOT_TTL_MS = 120_000
let cachedCatalogSnapshot: { products: any[]; ts: number } | null = null
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/
const MAX_MESSAGE_CHARS = 2000
const MAX_IMAGE_BASE64_CHARS = 7_500_000

function isValidImageBase64(val: unknown): val is string {
  if (typeof val !== "string" || !val || val.length > MAX_IMAGE_BASE64_CHARS) return false
  if (val.startsWith("data:")) {
    return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(val)
  }
  return /^[A-Za-z0-9+/=\r\n]+$/.test(val)
}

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

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const actorId = ((req as any).auth_context?.actor_id as string | undefined) || null

  const {
    session_id,
    message,
    is_agent,
    customer_name,
    image_base64,
    selected_product_id,
    feedback,
    memory_consent,
    clear_room_context,
  } = (req.body || {}) as any

  if (!session_id || typeof session_id !== "string" || !SESSION_ID_RE.test(session_id)) {
    return res.status(400).json({ error: "A valid session_id is required" })
  }

  if (!message && !image_base64 && !feedback && !clear_room_context) {
    return res.status(400).json({ error: "session_id and message are required" })
  }

  if (image_base64 !== undefined && image_base64 !== null && !isValidImageBase64(image_base64)) {
    return res.status(400).json({ error: "Invalid or oversized image payload (JPEG/PNG/WEBP only)" })
  }

  const effectiveMessage = String(
    message || (image_base64 ? "Please analyze this uploaded image." : "")
  )
    .trim()
    .slice(0, MAX_MESSAGE_CHARS)
  const safeCustomerName =
    typeof customer_name === "string" ? customer_name.trim().slice(0, 120) : null
  const persistedUserText = image_base64
    ? `[Image Attached] ${effectiveMessage}`.trim()
    : effectiveMessage

  // 1. Fetch or Create Conversation
  const conversations = await chatbotService.listConversations(
    { session_id },
    { relations: ["messages"] }
  )

  let conversation = conversations[0]
  if (conversation?.customer_id && conversation.customer_id !== actorId) {
    return res.status(403).json({ error: "You do not have permission to access this conversation" })
  }

  let isFirstEnquiry = false
  if (!conversation) {
    isFirstEnquiry = Boolean(is_agent)
    conversation = await chatbotService.createConversations({
      session_id,
      customer_id: actorId,
      customer_name: safeCustomerName || null,
      status: is_agent ? "agent_active" : "bot_active",
    })
  } else {
    if (!conversation.customer_id && actorId) {
      conversation = await chatbotService.updateConversations({
        id: conversation.id,
        customer_id: actorId,
      })
    }
    if (is_agent && conversation.status !== "agent_active") {
      isFirstEnquiry = true
      conversation = await chatbotService.updateConversations({
        id: conversation.id,
        status: "agent_active",
        ...(safeCustomerName ? { customer_name: safeCustomerName } : {}),
      })
    } else if (!is_agent && conversation.status === "agent_active") {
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
  }

  // Build authoritative history from persisted DB messages (never trust arbitrary client-supplied history)
  const dbMessages = Array.isArray(conversation?.messages) ? conversation.messages : []
  const authoritativeHistory = dbMessages
    .filter((m: any) => m?.sender_type === "user" || m?.sender_type === "bot")
    .slice(-10)
    .map((m: any) => ({
      role: m.sender_type === "user" ? "user" : "assistant",
      content: String(m.content || "").slice(0, MAX_MESSAGE_CHARS),
    }))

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
        customerName: conversation.customer_name || safeCustomerName || null,
        message: persistedUserText,
        isFirstEnquiry,
      })
    } catch (tgErr) {
      console.warn("[Telegram] Notification failed:", tgErr)
    }

    return res.json({
      answer: "Message sent to agent.",
      status: "agent_active",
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
  const internalKey = process.env.INTERNAL_API_SECRET?.trim() || ""

  for (const baseUrl of candidateUrls) {
    try {
      const pythonRes = await fetch(`${baseUrl}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-safina-session-id": String(session_id),
          ...(incomingPubKey ? { "x-publishable-api-key": incomingPubKey } : {}),
          ...(internalKey ? { "x-internal-api-key": internalKey } : {}),
        },
        body: JSON.stringify({
          session_id,
          message: effectiveMessage,
          history: authoritativeHistory,
          ...(incomingPubKey ? { publishable_key: incomingPubKey } : {}),
          medusa_url: medusaSelfUrl,
          ...(catalogSnapshot ? { catalog_products: catalogSnapshot } : {}),
          ...(image_base64 ? { image_base64 } : {}),
          ...(typeof selected_product_id === "string" ? { selected_product_id: selected_product_id.slice(0, 128) } : {}),
          ...(feedback && typeof feedback === "object" ? { feedback } : {}),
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

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const sessionId = req.query.session_id as string
  const actorId = ((req as any).auth_context?.actor_id as string | undefined) || null

  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    return res.status(400).json({ error: "Invalid or missing session_id" })
  }

  const chatbotService = req.scope.resolve(CHATBOT_MODULE)
  const conversations = await chatbotService.listConversations({ session_id: sessionId })
  const conversation = conversations[0]
  if (conversation?.customer_id && conversation.customer_id !== actorId) {
    return res.status(403).json({ error: "You do not have permission to clear this session" })
  }

  const configuredChatbotUrl = process.env.CHATBOT_URL?.replace(/\/$/, "")
  const targetBase =
    configuredChatbotUrl || (process.env.NODE_ENV !== "production" ? "http://127.0.0.1:8001" : "")
  const internalKey = process.env.INTERNAL_API_SECRET?.trim() || ""

  if (!targetBase) {
    return res.status(503).json({ cleared: false, error: "Chatbot service URL is not configured" })
  }

  try {
    const resp = await fetch(`${targetBase}/memory/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: internalKey ? { "x-internal-api-key": internalKey } : {},
      signal: AbortSignal.timeout(5000),
    })
    if (!resp.ok) {
      return res.status(502).json({ cleared: false, error: "Failed to clear assistant memory" })
    }
    return res.json({ cleared: true, session_id: sessionId })
  } catch {
    return res.status(502).json({ cleared: false, error: "Assistant service unreachable" })
  }
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const sessionId = req.query.session_id as string
  const actorId = ((req as any).auth_context?.actor_id as string | undefined) || null
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)

  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    return res.status(400).json({ error: "Invalid or missing session_id" })
  }

  const conversations = await chatbotService.listConversations(
    { session_id: sessionId },
    { relations: ["messages"] }
  )

  const conversation = conversations[0]
  if (!conversation) {
    return res.json({ messages: [] })
  }

  if (conversation.customer_id && conversation.customer_id !== actorId) {
    return res.status(403).json({ error: "You do not have permission to view this conversation" })
  }

  return res.json({ messages: conversation.messages })
}
