import crypto from "crypto"
import { Pool } from "pg"

export type SupportState = "ai_active" | "human_requested" | "human_active" | "resolved"

const TELEGRAM_API_BASE = "https://api.telegram.org"
const TELEGRAM_TIMEOUT_MS = 8000
const TELEGRAM_MAX_RETRIES = 2

let pool: Pool | null = null
let schemaInitPromise: Promise<void> | null = null

export function getTelegramDbPool(): Pool {
  if (!pool) {
    const conn = process.env.DATABASE_URL
    if (!conn) {
      throw new Error("DATABASE_URL is not configured for Telegram integration")
    }
    pool = new Pool({ connectionString: conn })
  }
  return pool
}

export async function ensureTelegramTables(dbPool?: Pool): Promise<void> {
  if (schemaInitPromise && !dbPool) return schemaInitPromise
  const run = async () => {
    const db = dbPool || getTelegramDbPool()
    await db.query(`
      CREATE SEQUENCE IF NOT EXISTS telegram_conv_code_seq START 1001;

      CREATE TABLE IF NOT EXISTS telegram_conversation_state (
        short_code INTEGER PRIMARY KEY DEFAULT nextval('telegram_conv_code_seq'),
        conversation_id TEXT UNIQUE NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
        session_id TEXT NOT NULL,
        support_state TEXT NOT NULL DEFAULT 'ai_active'
          CHECK (support_state IN ('ai_active', 'human_requested', 'human_active', 'resolved')),
        assigned_agent_telegram_id TEXT,
        last_notified_at TIMESTAMPTZ,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_tg_conv_state_status
        ON telegram_conversation_state (support_state, updated_at DESC);

      CREATE TABLE IF NOT EXISTS telegram_message_mappings (
        id TEXT PRIMARY KEY,
        telegram_chat_id TEXT NOT NULL,
        telegram_message_id BIGINT NOT NULL,
        conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
        short_code INTEGER,
        agent_telegram_user_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (telegram_chat_id, telegram_message_id)
      );

      CREATE INDEX IF NOT EXISTS idx_tg_msg_map_conv
        ON telegram_message_mappings (conversation_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS telegram_processed_updates (
        update_id BIGINT PRIMARY KEY,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `)
  }

  if (dbPool) {
    return run()
  }

  schemaInitPromise = run().catch((err) => {
    schemaInitPromise = null
    throw err
  })
  return schemaInitPromise
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function verifyTelegramWebhookSecret(headerSecret: string | undefined): boolean {
  const configured = process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!configured) return false
  if (!headerSecret) return false
  const a = Buffer.from(configured, "utf8")
  const b = Buffer.from(headerSecret.trim(), "utf8")
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function isAuthorizedTelegramAdmin(userId?: number | string, chatId?: number | string): boolean {
  const expectedUser = process.env.TELEGRAM_ADMIN_USER_ID?.trim()
  const expectedChat = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim()
  if (!expectedUser) return false
  if (String(userId ?? "") !== expectedUser) return false
  if (expectedChat && String(chatId ?? "") !== expectedChat) return false
  return true
}

export async function callTelegramApi(
  method: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; result?: any; error?: string; statusCode?: number }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN not configured" }
  }

  const url = `${TELEGRAM_API_BASE}/bot${token}/${method}`
  let lastErr = "Unknown Telegram API error"
  let lastStatus: number | undefined

  for (let attempt = 0; attempt <= TELEGRAM_MAX_RETRIES; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      })
      lastStatus = res.status
      const data = (await res.json().catch(() => ({}))) as any

      if (res.ok && data?.ok) {
        return { ok: true, result: data.result, statusCode: res.status }
      }

      lastErr = data?.description || `Telegram HTTP ${res.status}`
      // Retry only on rate limit (429) or 5xx transient errors
      if ((res.status === 429 || res.status >= 500) && attempt < TELEGRAM_MAX_RETRIES) {
        const retryAfterMs =
          res.status === 429 && data?.parameters?.retry_after
            ? Number(data.parameters.retry_after) * 1000
            : 400 * (attempt + 1)
        await new Promise((r) => setTimeout(r, Math.min(retryAfterMs, 3000)))
        continue
      }

      return { ok: false, error: lastErr, statusCode: res.status }
    } catch (err: any) {
      lastErr = err?.name === "TimeoutError" ? "Telegram API timeout" : err?.message || "Network error"
      if (attempt < TELEGRAM_MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
        continue
      }
    }
  }

  return { ok: false, error: lastErr, statusCode: lastStatus }
}

export async function getOrCreateTelegramConversationState(
  params: {
    conversationId: string
    sessionId: string
    supportState?: SupportState
  },
  dbPool?: Pool
): Promise<{ shortCode: number; conversationId: string; supportState: SupportState }> {
  await ensureTelegramTables(dbPool)
  const db = dbPool || getTelegramDbPool()

  const existing = await db.query(
    `SELECT short_code, conversation_id, support_state
     FROM telegram_conversation_state
     WHERE conversation_id = $1`,
    [params.conversationId]
  )

  if (existing.rows.length > 0) {
    const row = existing.rows[0]
    if (params.supportState && params.supportState !== row.support_state) {
      await db.query(
        `UPDATE telegram_conversation_state
         SET support_state = $2,
             resolved_at = CASE WHEN $2 = 'resolved' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE conversation_id = $1`,
        [params.conversationId, params.supportState]
      )
      return {
        shortCode: Number(row.short_code),
        conversationId: row.conversation_id,
        supportState: params.supportState,
      }
    }
    return {
      shortCode: Number(row.short_code),
      conversationId: row.conversation_id,
      supportState: row.support_state as SupportState,
    }
  }

  const initialState: SupportState = params.supportState || "ai_active"
  const inserted = await db.query(
    `INSERT INTO telegram_conversation_state (conversation_id, session_id, support_state, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (conversation_id) DO UPDATE SET updated_at = NOW()
     RETURNING short_code, conversation_id, support_state`,
    [params.conversationId, params.sessionId, initialState]
  )

  const row = inserted.rows[0]
  return {
    shortCode: Number(row.short_code),
    conversationId: row.conversation_id,
    supportState: row.support_state as SupportState,
  }
}

export async function setConversationSupportState(
  conversationId: string,
  sessionId: string,
  supportState: SupportState,
  agentTelegramUserId?: string,
  dbPool?: Pool
): Promise<void> {
  await getOrCreateTelegramConversationState({ conversationId, sessionId, supportState }, dbPool)
  if (agentTelegramUserId) {
    const db = dbPool || getTelegramDbPool()
    await db.query(
      `UPDATE telegram_conversation_state
       SET assigned_agent_telegram_id = $2, updated_at = NOW()
       WHERE conversation_id = $1`,
      [conversationId, agentTelegramUserId]
    )
  }
}

function parseCustomerDisplay(rawCustomerName?: string | null, rawMessage?: string): {
  name: string
  email: string | null
  cleanMessage: string
} {
  let name = "Website Guest"
  let email: string | null = null
  let cleanMessage = String(rawMessage || "").trim()

  if (rawCustomerName) {
    const parenMatch = rawCustomerName.match(/^(.+?)\s*\(([^@\s]+@[^@\s]+\.[^@\s]+)\)\s*$/)
    if (parenMatch) {
      name = parenMatch[1].trim()
      email = parenMatch[2].trim()
    } else {
      name = rawCustomerName.trim()
    }
  }

  // Also extract Name:/Email: prefix if submitted from pre-chat enquiry form
  const formMatch = cleanMessage.match(/^Name:\s*(.+)\nEmail:\s*([^\n]+)\n\n([\s\S]+)$/i)
  if (formMatch) {
    if (!rawCustomerName || name === "Website Guest") name = formMatch[1].trim()
    if (!email) email = formMatch[2].trim()
    cleanMessage = formMatch[3].trim()
  }

  return { name, email, cleanMessage }
}

export async function notifyAdminNewCustomerMessage(
  params: {
    conversationId: string
    sessionId: string
    customerName?: string | null
    message: string
    isFirstEnquiry?: boolean
  },
  deps?: { dbPool?: Pool; fetchImpl?: typeof fetch }
): Promise<{ sent: boolean; shortCode: number; telegramMessageId?: number; error?: string }> {
  const db = deps?.dbPool || getTelegramDbPool()
  const state = await getOrCreateTelegramConversationState(
    {
      conversationId: params.conversationId,
      sessionId: params.sessionId,
    },
    db
  )

  const targetState: SupportState =
    state.supportState === "human_active" ? "human_active" : "human_requested"
  if (state.supportState !== targetState) {
    await setConversationSupportState(params.conversationId, params.sessionId, targetState, undefined, db)
  }

  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim()
  if (!adminChatId) {
    console.warn("[Telegram] TELEGRAM_ADMIN_CHAT_ID is not configured; skipping notification.")
    return { sent: false, shortCode: state.shortCode, error: "TELEGRAM_ADMIN_CHAT_ID not configured" }
  }

  const parsed = parseCustomerDisplay(params.customerName, params.message)
  const statusLabel = targetState === "human_active" ? "Agent Active" : "Waiting for agent"
  const header =
    params.isFirstEnquiry || targetState === "human_requested"
      ? "🔔 <b>NEW CUSTOMER ENQUIRY</b>"
      : "💬 <b>CUSTOMER REPLY</b>"

  const text =
    `${header}\n\n` +
    `<b>Conversation:</b> #${state.shortCode}\n` +
    `<b>Customer:</b> ${escapeHtml(parsed.name)}\n` +
    (parsed.email ? `<b>Email:</b> ${escapeHtml(parsed.email)}\n` : "") +
    `<b>Message:</b>\n${escapeHtml(parsed.cleanMessage)}\n\n` +
    `<b>Status:</b> ${statusLabel}\n` +
    `<i>Safina Carpets Support — Tap Reply on this message to respond</i>`

  const apiRes = await callTelegramApi(
    "sendMessage",
    {
      chat_id: adminChatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    },
    deps?.fetchImpl
  )

  if (!apiRes.ok || !apiRes.result?.message_id) {
    console.warn(`[Telegram] Failed to send notification for #${state.shortCode}:`, apiRes.error)
    return { sent: false, shortCode: state.shortCode, error: apiRes.error }
  }

  const tgMsgId = Number(apiRes.result.message_id)
  const mapId = `tgmap_${crypto.randomBytes(10).toString("hex")}`
  await db.query(
    `INSERT INTO telegram_message_mappings
      (id, telegram_chat_id, telegram_message_id, conversation_id, short_code, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (telegram_chat_id, telegram_message_id) DO NOTHING`,
    [mapId, String(adminChatId), tgMsgId, params.conversationId, state.shortCode]
  )

  await db.query(
    `UPDATE telegram_conversation_state SET last_notified_at = NOW(), updated_at = NOW() WHERE conversation_id = $1`,
    [params.conversationId]
  )

  return { sent: true, shortCode: state.shortCode, telegramMessageId: tgMsgId }
}

export async function markTelegramUpdateProcessedIfNew(
  updateId: number,
  dbPool?: Pool
): Promise<boolean> {
  await ensureTelegramTables(dbPool)
  const db = dbPool || getTelegramDbPool()
  const res = await db.query(
    `INSERT INTO telegram_processed_updates (update_id, processed_at)
     VALUES ($1, NOW())
     ON CONFLICT (update_id) DO NOTHING
     RETURNING update_id`,
    [updateId]
  )
  return res.rows.length > 0
}

export async function findConversationByTelegramReply(
  chatId: string | number,
  replyToMessageId: number,
  dbPool?: Pool
): Promise<{ conversationId: string; shortCode: number; supportState: SupportState } | null> {
  await ensureTelegramTables(dbPool)
  const db = dbPool || getTelegramDbPool()
  const res = await db.query(
    `SELECT m.conversation_id, COALESCE(s.short_code, m.short_code) AS short_code,
            COALESCE(s.support_state, 'human_requested') AS support_state
     FROM telegram_message_mappings m
     LEFT JOIN telegram_conversation_state s ON s.conversation_id = m.conversation_id
     WHERE m.telegram_chat_id = $1 AND m.telegram_message_id = $2
     LIMIT 1`,
    [String(chatId), replyToMessageId]
  )
  if (res.rows.length === 0) return null
  const row = res.rows[0]
  return {
    conversationId: row.conversation_id,
    shortCode: Number(row.short_code),
    supportState: row.support_state as SupportState,
  }
}

export async function findConversationByShortCode(
  shortCode: number,
  dbPool?: Pool
): Promise<{ conversationId: string; shortCode: number; sessionId: string; supportState: SupportState } | null> {
  await ensureTelegramTables(dbPool)
  const db = dbPool || getTelegramDbPool()
  const res = await db.query(
    `SELECT conversation_id, short_code, session_id, support_state
     FROM telegram_conversation_state
     WHERE short_code = $1
     LIMIT 1`,
    [shortCode]
  )
  if (res.rows.length === 0) return null
  const row = res.rows[0]
  return {
    conversationId: row.conversation_id,
    shortCode: Number(row.short_code),
    sessionId: row.session_id,
    supportState: row.support_state as SupportState,
  }
}

export async function listActiveSupportConversations(
  limit = 10,
  dbPool?: Pool
): Promise<Array<{ shortCode: number; conversationId: string; customerName: string | null; supportState: SupportState }>> {
  await ensureTelegramTables(dbPool)
  const db = dbPool || getTelegramDbPool()
  const res = await db.query(
    `SELECT s.short_code, s.conversation_id, c.customer_name, s.support_state
     FROM telegram_conversation_state s
     JOIN conversation c ON c.id = s.conversation_id AND c.deleted_at IS NULL
     WHERE s.support_state IN ('human_requested', 'human_active')
     ORDER BY COALESCE(s.last_notified_at, s.updated_at) DESC
     LIMIT $1`,
    [limit]
  )
  return res.rows.map((r) => ({
    shortCode: Number(r.short_code),
    conversationId: r.conversation_id,
    customerName: r.customer_name || null,
    supportState: r.support_state as SupportState,
  }))
}
