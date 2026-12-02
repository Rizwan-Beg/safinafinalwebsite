const test = require("node:test")
const assert = require("node:assert/strict")
const crypto = require("node:crypto")
const { Pool } = require("pg")

const {
  ensureTelegramTables,
  findConversationByTelegramReply,
  isAuthorizedTelegramAdmin,
  markTelegramUpdateProcessedIfNew,
  notifyAdminNewCustomerMessage,
  setConversationSupportState,
  verifyTelegramWebhookSecret,
} = require("../../.medusa/server/src/utils/telegram-support")

const {
  POST: telegramWebhookPost,
} = require("../../.medusa/server/src/api/integrations/telegram/webhook/route")

const DATABASE_URL = process.env.DATABASE_URL

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
  }
}

test("verifyTelegramWebhookSecret validates timing-safe header", () => {
  const prev = process.env.TELEGRAM_WEBHOOK_SECRET
  process.env.TELEGRAM_WEBHOOK_SECRET = "test_secret_123"
  assert.equal(verifyTelegramWebhookSecret("test_secret_123"), true)
  assert.equal(verifyTelegramWebhookSecret("wrong_secret"), false)
  assert.equal(verifyTelegramWebhookSecret(undefined), false)
  process.env.TELEGRAM_WEBHOOK_SECRET = prev
})

test("isAuthorizedTelegramAdmin rejects unauthorized users and chats", () => {
  const prevUser = process.env.TELEGRAM_ADMIN_USER_ID
  const prevChat = process.env.TELEGRAM_ADMIN_CHAT_ID
  process.env.TELEGRAM_ADMIN_USER_ID = "111222333"
  process.env.TELEGRAM_ADMIN_CHAT_ID = "111222333"

  assert.equal(isAuthorizedTelegramAdmin(111222333, 111222333), true)
  assert.equal(isAuthorizedTelegramAdmin(999888777, 111222333), false)
  assert.equal(isAuthorizedTelegramAdmin(111222333, 999888777), false)

  process.env.TELEGRAM_ADMIN_USER_ID = prevUser
  process.env.TELEGRAM_ADMIN_CHAT_ID = prevChat
})

test(
  "End-to-end Telegram notification, reply webhook, concurrent chats, security, and idempotency",
  { skip: !DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: DATABASE_URL })
    await ensureTelegramTables(pool)

    const prevToken = process.env.TELEGRAM_BOT_TOKEN
    const prevChat = process.env.TELEGRAM_ADMIN_CHAT_ID
    const prevUser = process.env.TELEGRAM_ADMIN_USER_ID
    const prevSecret = process.env.TELEGRAM_WEBHOOK_SECRET
    const prevFetch = global.fetch

    process.env.TELEGRAM_BOT_TOKEN = "mock_bot_token"
    process.env.TELEGRAM_ADMIN_CHAT_ID = "5550001"
    process.env.TELEGRAM_ADMIN_USER_ID = "5550001"
    process.env.TELEGRAM_WEBHOOK_SECRET = "wh_secret_test"

    const convA = `conv_test_${crypto.randomBytes(6).toString("hex")}`
    const convB = `conv_test_${crypto.randomBytes(6).toString("hex")}`
    const sessA = `sess_test_a_${Date.now()}`
    const sessB = `sess_test_b_${Date.now()}`
    const upd1 = Math.floor(Date.now() % 1_000_000_000)
    const upd2 = upd1 + 1
    const upd3 = upd1 + 2

    const savedAgentMessages = []
    const convStatuses = { [convA]: "agent_active", [convB]: "agent_active" }

    const mockChatbotService = {
      listConversations: async ({ id }) => {
        if (id === convA) return [{ id: convA, session_id: sessA, status: convStatuses[convA] }]
        if (id === convB) return [{ id: convB, session_id: sessB, status: convStatuses[convB] }]
        return []
      },
      createMessages: async (msg) => {
        savedAgentMessages.push(msg)
        return msg
      },
      updateConversations: async ({ id, status }) => {
        convStatuses[id] = status
        return { id, status }
      },
    }

    try {
      await pool.query(
        `INSERT INTO conversation (id, session_id, customer_name, status) VALUES
         ($1, $2, 'John (john@example.com)', 'agent_active'),
         ($3, $4, 'Sara (sara@example.com)', 'agent_active')`,
        [convA, sessA, convB, sessB]
      )

      let nextTgMsgId = 90001
      const sentPayloads = []
      const mockFetch = async (_url, init) => {
        const body = JSON.parse(init.body)
        sentPayloads.push(body)
        const msgId = nextTgMsgId++
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: { message_id: msgId } }),
        }
      }
      global.fetch = mockFetch

      // 1. Notifications for two concurrent customer conversations
      const notifA = await notifyAdminNewCustomerMessage(
        {
          conversationId: convA,
          sessionId: sessA,
          customerName: "John (john@example.com)",
          message: "I'm interested in a 10x14 wool rug.",
          isFirstEnquiry: true,
        },
        { dbPool: pool, fetchImpl: mockFetch }
      )
      const notifB = await notifyAdminNewCustomerMessage(
        {
          conversationId: convB,
          sessionId: sessB,
          customerName: "Sara (sara@example.com)",
          message: "Do you have 6x9 Persian rugs?",
          isFirstEnquiry: true,
        },
        { dbPool: pool, fetchImpl: mockFetch }
      )

      assert.equal(notifA.sent, true)
      assert.equal(notifB.sent, true)
      assert.notEqual(notifA.shortCode, notifB.shortCode)
      assert.ok(sentPayloads[0].text.includes(`#${notifA.shortCode}`))
      assert.ok(sentPayloads[0].text.includes("John"))
      assert.ok(sentPayloads[0].text.includes("john@example.com"))

      // 2. Webhook rejects invalid secret token (401)
      const badSecretRes = createMockRes()
      await telegramWebhookPost(
        { headers: { "x-telegram-bot-api-secret-token": "wrong" }, body: { update_id: upd1 }, scope: { resolve: () => mockChatbotService } },
        badSecretRes
      )
      assert.equal(badSecretRes.statusCode, 401)

      // 3. Webhook rejects unauthorized Telegram user (403)
      const unauthRes = createMockRes()
      await telegramWebhookPost(
        {
          headers: { "x-telegram-bot-api-secret-token": "wh_secret_test" },
          body: {
            update_id: upd1,
            message: {
              message_id: 1,
              from: { id: 999999 },
              chat: { id: 5550001 },
              text: "Unauthorized reply",
              reply_to_message: { message_id: notifA.telegramMessageId },
            },
          },
          scope: { resolve: () => mockChatbotService },
        },
        unauthRes
      )
      assert.equal(unauthRes.statusCode, 403)
      assert.equal(savedAgentMessages.length, 0)

      // 4. Valid admin reply to notification A routes ONLY to convA and saves human_agent message
      const validReq = {
        headers: { "x-telegram-bot-api-secret-token": "wh_secret_test" },
        body: {
          update_id: upd2,
          message: {
            message_id: 2,
            from: { id: 5550001 },
            chat: { id: 5550001 },
            text: "Hello John! Yes, we can make a custom 10x14 wool rug.",
            reply_to_message: { message_id: notifA.telegramMessageId },
          },
        },
        scope: { resolve: () => mockChatbotService },
      }
      const validRes = createMockRes()
      await telegramWebhookPost(validReq, validRes)
      assert.equal(validRes.statusCode, 200)
      assert.equal(validRes.body.conversationId, convA)
      assert.equal(savedAgentMessages.length, 1)
      assert.equal(savedAgentMessages[0].sender_type, "human_agent")
      assert.equal(savedAgentMessages[0].conversation_id, convA)

      // 5. Duplicate Telegram update_id is NOT processed twice
      const dupRes = createMockRes()
      await telegramWebhookPost(validReq, dupRes)
      assert.equal(dupRes.statusCode, 200)
      assert.equal(dupRes.body.duplicate, true)
      assert.equal(savedAgentMessages.length, 1)

      // 6. Unknown reply_to_message is safely rejected without saving any message
      const unknownRes = createMockRes()
      await telegramWebhookPost(
        {
          headers: { "x-telegram-bot-api-secret-token": "wh_secret_test" },
          body: {
            update_id: upd3,
            message: {
              message_id: 3,
              from: { id: 5550001 },
              chat: { id: 5550001 },
              text: "Reply to unknown message",
              reply_to_message: { message_id: 88888888 },
            },
          },
          scope: { resolve: () => mockChatbotService },
        },
        unknownRes
      )
      assert.equal(unknownRes.statusCode, 200)
      assert.equal(savedAgentMessages.length, 1)
    } finally {
      global.fetch = prevFetch
      await pool.query(`DELETE FROM telegram_processed_updates WHERE update_id IN ($1, $2, $3)`, [upd1, upd2, upd3]).catch(() => {})
      await pool.query(`DELETE FROM conversation WHERE id IN ($1, $2)`, [convA, convB]).catch(() => {})
      await pool.end()
      process.env.TELEGRAM_BOT_TOKEN = prevToken
      process.env.TELEGRAM_ADMIN_CHAT_ID = prevChat
      process.env.TELEGRAM_ADMIN_USER_ID = prevUser
      process.env.TELEGRAM_WEBHOOK_SECRET = prevSecret
    }
  }
)
