import crypto from "crypto"
import { Pool } from "pg"

const GRAPH_API_VERSION = process.env.WHATSAPP_GRAPH_VERSION || "v21.0"
const WINDOW_24H_MS = 24 * 60 * 60 * 1000

let pool: Pool | null = null
let schemaInitPromise: Promise<void> | null = null

function getPool(): Pool {
  if (!pool) {
    const conn = process.env.DATABASE_URL
    if (!conn) {
      throw new Error("DATABASE_URL is not configured for WhatsApp integration")
    }
    pool = new Pool({ connectionString: conn })
  }
  return pool
}

export async function ensureWhatsAppTables(): Promise<void> {
  if (schemaInitPromise) return schemaInitPromise
  schemaInitPromise = (async () => {
    const db = getPool()
    await db.query(`
      CREATE SEQUENCE IF NOT EXISTS whatsapp_conv_code_seq START 1001;

      CREATE TABLE IF NOT EXISTS whatsapp_conversation_map (
        short_code INTEGER PRIMARY KEY DEFAULT nextval('whatsapp_conv_code_seq'),
        conversation_id TEXT UNIQUE NOT NULL,
        session_id TEXT NOT NULL,
        customer_name TEXT,
        last_notified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS whatsapp_message_log (
        id TEXT PRIMARY KEY,
        wa_message_id TEXT UNIQUE,
        conversation_id TEXT NOT NULL,
        short_code INTEGER,
        direction TEXT NOT NULL,
        sender_number TEXT,
        recipient_number TEXT,
        content TEXT,
        delivery_status TEXT NOT NULL DEFAULT 'queued',
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_wa_msg_log_conv ON whatsapp_message_log (conversation_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS whatsapp_admin_state (
        admin_number TEXT PRIMARY KEY,
        last_inbound_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `)
  })().catch((err) => {
    schemaInitPromise = null
    throw err
  })
  return schemaInitPromise
}

export function normalizePhoneDigits(phone: string | undefined | null): string {
  return String(phone || "").replace(/\D/g, "")
}

export function verifyWhatsAppSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined
): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim()
  if (!appSecret) {
    // App secret not set: allow in dev/initial setup, warn in logs
    return true
  }
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false
  }
  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", appSecret)
      .update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody)
      .digest("hex")

  const a = Buffer.from(expected, "utf8")
  const b = Buffer.from(signatureHeader, "utf8")
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export async function getOrCreateConversationMap(params: {
  conversationId: string
  sessionId: string
  customerName?: string | null
}): Promise<{ shortCode: number; conversationId: string; sessionId: string; customerName: string | null }> {
  await ensureWhatsAppTables()
  const db = getPool()

  const existing = await db.query(
    `SELECT short_code, conversation_id, session_id, customer_name
     FROM whatsapp_conversation_map
     WHERE conversation_id = $1`,
    [params.conversationId]
  )

  if (existing.rows.length > 0) {
    const row = existing.rows[0]
    if (params.customerName && params.customerName !== row.customer_name) {
      await db.query(
        `UPDATE whatsapp_conversation_map SET customer_name = $2, updated_at = NOW() WHERE conversation_id = $1`,
        [params.conversationId, params.customerName]
      )
    }
    return {
      shortCode: Number(row.short_code),
      conversationId: row.conversation_id,
      sessionId: row.session_id,
      customerName: params.customerName || row.customer_name || null,
    }
  }

  const inserted = await db.query(
    `INSERT INTO whatsapp_conversation_map (conversation_id, session_id, customer_name, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (conversation_id) DO UPDATE SET updated_at = NOW()
     RETURNING short_code, conversation_id, session_id, customer_name`,
    [params.conversationId, params.sessionId, params.customerName || null]
  )

  const row = inserted.rows[0]
  return {
    shortCode: Number(row.short_code),
    conversationId: row.conversation_id,
    sessionId: row.session_id,
    customerName: row.customer_name || null,
  }
}

async function isWithin24HourWindow(adminDigits: string): Promise<boolean> {
  await ensureWhatsAppTables()
  const db = getPool()
  const res = await db.query(
    `SELECT last_inbound_at FROM whatsapp_admin_state WHERE admin_number = $1`,
    [adminDigits]
  )
  if (res.rows.length === 0) return false
  const lastInbound = new Date(res.rows[0].last_inbound_at).getTime()
  return Date.now() - lastInbound < WINDOW_24H_MS
}

async function callWhatsAppMessagesApi(payload: Record<string, any>): Promise<{
  ok: boolean
  waMessageId?: string
  errorCode?: number
  errorMessage?: string
}> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()

  if (!token || !phoneNumberId || phoneNumberId === "ENTER_YOUR_PHONE_NUMBER_ID") {
    return { ok: false, errorMessage: "WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured" }
  }

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...payload,
    }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false,
      errorCode: data?.error?.code,
      errorMessage: data?.error?.message || `HTTP ${res.status}`,
    }
  }

  return {
    ok: true,
    waMessageId: data?.messages?.[0]?.id,
  }
}

async function logWhatsAppMessage(entry: {
  waMessageId?: string | null
  conversationId: string
  shortCode?: number | null
  direction: "outbound_alert" | "inbound_admin_reply" | "outbound_system"
  senderNumber?: string | null
  recipientNumber?: string | null
  content: string
  deliveryStatus: "queued" | "sent" | "delivered" | "read" | "failed"
  errorMessage?: string | null
}) {
  await ensureWhatsAppTables()
  const db = getPool()
  const id = `wamsg_${crypto.randomBytes(10).toString("hex")}`
  await db.query(
    `INSERT INTO whatsapp_message_log
      (id, wa_message_id, conversation_id, short_code, direction, sender_number, recipient_number, content, delivery_status, error_message, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
     ON CONFLICT (wa_message_id) DO NOTHING`,
    [
      id,
      entry.waMessageId || null,
      entry.conversationId,
      entry.shortCode ?? null,
      entry.direction,
      entry.senderNumber || null,
      entry.recipientNumber || null,
      entry.content,
      entry.deliveryStatus,
      entry.errorMessage || null,
    ]
  )
}

export async function notifyAdminNewCustomerMessage(params: {
  conversationId: string
  sessionId: string
  customerName?: string | null
  message: string
}): Promise<{ sent: boolean; shortCode: number; error?: string }> {
  const map = await getOrCreateConversationMap({
    conversationId: params.conversationId,
    sessionId: params.sessionId,
    customerName: params.customerName,
  })

  const adminDigits = normalizePhoneDigits(process.env.WHATSAPP_ADMIN_NUMBER)
  if (!adminDigits || adminDigits.includes("X")) {
    console.warn("WHATSAPP_ADMIN_NUMBER is not configured; skipping WhatsApp alert.")
    return { sent: false, shortCode: map.shortCode, error: "WHATSAPP_ADMIN_NUMBER not configured" }
  }

  const displayCustomer = (map.customerName || "Website Guest").trim()
  const cleanMsg = String(params.message || "").trim()
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim()
  const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "en_US"
  const withinWindow = await isWithin24HourWindow(adminDigits)

  const textBody =
    `*Safina Carpets — Live Support*\n` +
    `*Conversation:* #${map.shortCode}\n` +
    `*Customer:* ${displayCustomer}\n\n` +
    `*Message:*\n"${cleanMsg}"\n\n` +
    `_Reply with:_\n` +
    `REPLY ${map.shortCode} <your message>\n` +
    `_(or swipe-reply directly to this message)_`

  const sendTemplate = async () => {
    if (!templateName) {
      return { ok: false, errorMessage: "Outside 24h window and WHATSAPP_TEMPLATE_NAME is not set" }
    }
    return callWhatsAppMessagesApi({
      to: adminDigits,
      type: "template",
      template: {
        name: templateName,
        language: { code: templateLang },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: String(map.shortCode) },
              { type: "text", text: displayCustomer.slice(0, 60) },
              { type: "text", text: cleanMsg.slice(0, 500) },
            ],
          },
        ],
      },
    })
  }

  let result: { ok: boolean; waMessageId?: string; errorCode?: number; errorMessage?: string }

  if (!withinWindow && templateName) {
    result = await sendTemplate()
  } else {
    result = await callWhatsAppMessagesApi({
      to: adminDigits,
      type: "text",
      text: { preview_url: false, body: textBody },
    })

    // Error 131047 = 24-hour customer service window expired -> fall back to approved template
    if (!result.ok && result.errorCode === 131047 && templateName) {
      result = await sendTemplate()
    }
  }

  await logWhatsAppMessage({
    waMessageId: result.waMessageId || null,
    conversationId: map.conversationId,
    shortCode: map.shortCode,
    direction: "outbound_alert",
    senderNumber: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
    recipientNumber: adminDigits,
    content: cleanMsg,
    deliveryStatus: result.ok ? "sent" : "failed",
    errorMessage: result.errorMessage || null,
  })

  if (result.ok) {
    const db = getPool()
    await db.query(
      `UPDATE whatsapp_conversation_map SET last_notified_at = NOW(), updated_at = NOW() WHERE conversation_id = $1`,
      [map.conversationId]
    )
  } else {
    console.warn(`WhatsApp alert failed for #${map.shortCode}:`, result.errorMessage)
  }

  return { sent: result.ok, shortCode: map.shortCode, error: result.errorMessage }
}

export async function sendAdminText(toDigits: string, body: string, conversationId = "system"): Promise<void> {
  const res = await callWhatsAppMessagesApi({
    to: toDigits,
    type: "text",
    text: { preview_url: false, body },
  })
  await logWhatsAppMessage({
    waMessageId: res.waMessageId || null,
    conversationId,
    direction: "outbound_system",
    senderNumber: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
    recipientNumber: toDigits,
    content: body,
    deliveryStatus: res.ok ? "sent" : "failed",
    errorMessage: res.errorMessage || null,
  }).catch(() => {})
}

export async function isDuplicateInboundEvent(waMessageId: string): Promise<boolean> {
  if (!waMessageId) return false
  await ensureWhatsAppTables()
  const db = getPool()
  const res = await db.query(
    `SELECT 1 FROM whatsapp_message_log WHERE wa_message_id = $1 LIMIT 1`,
    [waMessageId]
  )
  return res.rows.length > 0
}

export async function recordAdminInboundTimestamp(fromDigits: string): Promise<void> {
  await ensureWhatsAppTables()
  const db = getPool()
  await db.query(
    `INSERT INTO whatsapp_admin_state (admin_number, last_inbound_at, updated_at)
     VALUES ($1, NOW(), NOW())
     ON CONFLICT (admin_number) DO UPDATE SET last_inbound_at = NOW(), updated_at = NOW()`,
    [fromDigits]
  )
}

export async function updateDeliveryStatus(
  waMessageId: string,
  status: string,
  errorMessage?: string
): Promise<void> {
  if (!waMessageId) return
  await ensureWhatsAppTables()
  const db = getPool()
  await db.query(
    `UPDATE whatsapp_message_log
     SET delivery_status = $2,
         error_message = COALESCE($3, error_message),
         updated_at = NOW()
     WHERE wa_message_id = $1`,
    [waMessageId, status, errorMessage || null]
  )
}

export async function listRecentActiveConversations(limit = 8): Promise<
  Array<{ shortCode: number; conversationId: string; customerName: string | null }>
> {
  await ensureWhatsAppTables()
  const db = getPool()
  const res = await db.query(
    `SELECT short_code, conversation_id, customer_name
     FROM whatsapp_conversation_map
     ORDER BY COALESCE(last_notified_at, updated_at) DESC
     LIMIT $1`,
    [limit]
  )
  return res.rows.map((r) => ({
    shortCode: Number(r.short_code),
    conversationId: r.conversation_id,
    customerName: r.customer_name || null,
  }))
}

export async function resolveAndLogAdminReply(params: {
  waMessageId: string
  fromDigits: string
  text: string
  contextWaMessageId?: string
}): Promise<{
  ok: boolean
  conversationId?: string
  shortCode?: number
  replyText?: string
  errorReply?: string
}> {
  await ensureWhatsAppTables()
  const db = getPool()
  const trimmed = String(params.text || "").trim()

  let targetShortCode: number | null = null
  let replyText = ""

  // Format 1: "REPLY 1042 Hello..." or "#1042 Hello..." or "1042 Hello..."
  const cmdMatch = trimmed.match(/^(?:REPLY\s+)?#?(\d{3,8})\s+([\s\S]+)$/i)
  if (cmdMatch) {
    targetShortCode = Number(cmdMatch[1])
    replyText = cmdMatch[2].trim()
  } else if (params.contextWaMessageId) {
    // Format 2: Native WhatsApp swipe-reply to an alert message
    const ctxRes = await db.query(
      `SELECT short_code, conversation_id FROM whatsapp_message_log WHERE wa_message_id = $1 LIMIT 1`,
      [params.contextWaMessageId]
    )
    if (ctxRes.rows.length > 0 && ctxRes.rows[0].short_code) {
      targetShortCode = Number(ctxRes.rows[0].short_code)
      replyText = trimmed
    }
  }

  if (!targetShortCode || !replyText) {
    return {
      ok: false,
      errorReply:
        "Invalid reply format.\nUse:\nREPLY <ID> <message>\nExample: REPLY 1001 Yes, this rug is available.\nOr swipe-reply directly on a customer alert.\nSend LIST to see active chats.",
    }
  }

  const mapRes = await db.query(
    `SELECT conversation_id, short_code FROM whatsapp_conversation_map WHERE short_code = $1 LIMIT 1`,
    [targetShortCode]
  )

  if (mapRes.rows.length === 0) {
    return {
      ok: false,
      errorReply: `Conversation #${targetShortCode} was not found. Send LIST to view recent conversations.`,
    }
  }

  const conversationId = mapRes.rows[0].conversation_id as string

  await logWhatsAppMessage({
    waMessageId: params.waMessageId,
    conversationId,
    shortCode: targetShortCode,
    direction: "inbound_admin_reply",
    senderNumber: params.fromDigits,
    recipientNumber: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
    content: replyText,
    deliveryStatus: "delivered",
  })

  return {
    ok: true,
    conversationId,
    shortCode: targetShortCode,
    replyText,
  }
}
