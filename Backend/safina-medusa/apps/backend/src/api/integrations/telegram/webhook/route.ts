import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CHATBOT_MODULE } from "../../../../modules/chatbot"
import {
  callTelegramApi,
  escapeHtml,
  findConversationByShortCode,
  findConversationByTelegramReply,
  isAuthorizedTelegramAdmin,
  listActiveSupportConversations,
  markTelegramUpdateProcessedIfNew,
  setConversationSupportState,
  verifyTelegramWebhookSecret,
} from "../../../../utils/telegram-support"

/**
 * POST /integrations/telegram/webhook
 * Receives Telegram Bot API updates (admin replies & commands)
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const headerSecret = req.headers["x-telegram-bot-api-secret-token"] as string | undefined
  if (!verifyTelegramWebhookSecret(headerSecret)) {
    console.warn("[Telegram Webhook] Rejected request with invalid secret token.")
    return res.status(401).json({ ok: false, error: "Unauthorized" })
  }

  const update = (req.body || {}) as any
  const updateId = Number(update?.update_id)
  if (!updateId || Number.isNaN(updateId)) {
    return res.status(400).json({ ok: false, error: "Invalid update payload" })
  }

  // Idempotency: prevent duplicate processing of retried Telegram updates
  const isNew = await markTelegramUpdateProcessedIfNew(updateId)
  if (!isNew) {
    return res.status(200).json({ ok: true, duplicate: true })
  }

  const msg = update.message
  if (!msg || typeof msg.text !== "string") {
    // Supported update types only; ignore non-text/edited/service updates cleanly
    return res.status(200).json({ ok: true, ignored: true })
  }

  const fromUserId = msg.from?.id
  const chatId = msg.chat?.id
  const text = msg.text.trim()

  // Command: /start (allowed even before TELEGRAM_ADMIN_USER_ID is filled so admin can discover their IDs)
  if (text === "/start") {
    const authorized = isAuthorizedTelegramAdmin(fromUserId, chatId)
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text:
        `<b>Safina Carpets Support Bot</b>\n\n` +
        `Your Telegram User ID: <code>${escapeHtml(fromUserId)}</code>\n` +
        `Your Chat ID: <code>${escapeHtml(chatId)}</code>\n` +
        `Status: ${authorized ? "✅ Authorized Admin" : "⚠️ Not yet authorized in backend .env"}\n\n` +
        `Tap <b>Reply</b> on any customer enquiry notification to respond directly.`,
    })
    return res.status(200).json({ ok: true })
  }

  // Enforce strict admin authorization for all other commands and customer replies
  if (!isAuthorizedTelegramAdmin(fromUserId, chatId)) {
    console.warn(`[Telegram Webhook] Rejected unauthorized sender user_id=${fromUserId}`)
    return res.status(403).json({ ok: false, error: "Forbidden" })
  }

  const chatbotService = req.scope.resolve(CHATBOT_MODULE) as any

  // Command: /help
  if (text === "/help") {
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text:
        `<b>Safina Carpets Support Commands</b>\n` +
        `• <b>Tap Reply</b> on any customer enquiry to send your response to their website chat\n` +
        `• <code>/status</code> — View active customer conversations\n` +
        `• <code>/resolve</code> (as a reply) or <code>/resolve 1001</code> — Mark conversation resolved`,
    })
    return res.status(200).json({ ok: true })
  }

  // Command: /status
  if (text === "/status") {
    const active = await listActiveSupportConversations(10)
    const body =
      active.length === 0
        ? "No active human-support conversations right now."
        : `<b>Active Support Conversations (${active.length})</b>\n\n` +
          active
            .map(
              (c) =>
                `• <b>#${c.shortCode}</b> — ${escapeHtml(c.customerName || "Website Guest")} (${c.supportState})`
            )
            .join("\n")
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text: body,
    })
    return res.status(200).json({ ok: true })
  }

  // Command: /resolve (via reply_to_message OR /resolve 1001)
  if (text.startsWith("/resolve")) {
    let target: { conversationId: string; shortCode: number } | null = null
    const codeMatch = text.match(/^\/resolve\s+#?(\d+)$/i)
    if (codeMatch) {
      target = await findConversationByShortCode(Number(codeMatch[1]))
    } else if (msg.reply_to_message?.message_id) {
      target = await findConversationByTelegramReply(chatId, Number(msg.reply_to_message.message_id))
    }

    if (!target) {
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: "Could not identify conversation. Reply to a customer alert with /resolve or use /resolve <ID>.",
      })
      return res.status(200).json({ ok: true })
    }

    const existingConvs = await chatbotService.listConversations({ id: target.conversationId })
    if (!existingConvs?.[0]) {
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: `Conversation #${target.shortCode} no longer exists.`,
      })
      return res.status(200).json({ ok: true })
    }

    await chatbotService.updateConversations({
      id: target.conversationId,
      status: "closed",
    })
    await setConversationSupportState(
      target.conversationId,
      existingConvs[0].session_id,
      "resolved",
      String(fromUserId)
    )
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: `✅ Conversation #${target.shortCode} marked as resolved.`,
    })
    return res.status(200).json({ ok: true })
  }

  // Native Telegram Reply handling (MUST use reply_to_message.message_id)
  const replyToId = msg.reply_to_message?.message_id
  if (!replyToId) {
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: "Please tap Reply directly on a customer enquiry notification so your message goes to the right customer. Send /status to list active chats.",
    })
    return res.status(200).json({ ok: true })
  }

  const mapped = await findConversationByTelegramReply(chatId, Number(replyToId))
  if (!mapped) {
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: "This message is not linked to an active website conversation. Please reply directly to a customer enquiry notification.",
    })
    return res.status(200).json({ ok: true })
  }

  // Always verify conversation exists in PostgreSQL (source of truth)
  const convs = await chatbotService.listConversations({ id: mapped.conversationId })
  const conversation = convs?.[0]
  if (!conversation) {
    await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: `Conversation #${mapped.shortCode} was not found in the database.`,
    })
    return res.status(200).json({ ok: true })
  }

  if (!text) {
    return res.status(200).json({ ok: true })
  }

  // Save agent reply in existing PostgreSQL `message` table (delivered to website via existing /store/chat polling)
  await chatbotService.createMessages({
    conversation_id: conversation.id,
    sender_type: "human_agent",
    content: text,
  })

  await chatbotService.updateConversations({
    id: conversation.id,
    status: "agent_active",
  })

  await setConversationSupportState(
    conversation.id,
    conversation.session_id,
    "human_active",
    String(fromUserId)
  )

  await callTelegramApi("sendMessage", {
    chat_id: chatId,
    reply_to_message_id: msg.message_id,
    text: `✓ Delivered to customer (#${mapped.shortCode})`,
  })

  return res.status(200).json({ ok: true, conversationId: conversation.id, shortCode: mapped.shortCode })
}
