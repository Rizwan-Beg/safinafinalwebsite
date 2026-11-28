# Safina Carpets — Meta WhatsApp Cloud API Live Support Setup Guide

This guide explains how to finish connecting your **Meta WhatsApp Cloud API** to Safina Carpets' website Agent Support chat.

---

## 1. Environment Variables (`Backend/safina-medusa/apps/backend/.env`)

The following variables have been added to `.env`:

| Variable | Value / What to Put |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | Your permanent System User token from Meta Business Settings (already pre-filled with the token you provided). |
| `WHATSAPP_PHONE_NUMBER_ID` | Found in **Meta App Dashboard → WhatsApp → API Setup** under *Phone number ID*. |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Found in **Meta App Dashboard → WhatsApp → API Setup** under *WhatsApp Business Account ID*. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | `safina_wa_verify_2026` (must match what you enter in Meta's Webhook Verify Token field). |
| `WHATSAPP_APP_SECRET` | Found in **Meta App Dashboard → App Settings → Basic → App Secret** (enables `X-Hub-Signature-256` verification). |
| `WHATSAPP_ADMIN_NUMBER` | Your personal/admin WhatsApp number in E.164 format **without `+`**, e.g. `919876543210`. |
| `WHATSAPP_TEMPLATE_NAME` | *(Optional, recommended for 24h window fallback)* Approved Meta template name, e.g. `safina_support_alert`. |
| `WHATSAPP_TEMPLATE_LANG` | `en_US` |

> **Security:** Never place `WHATSAPP_ACCESS_TOKEN` or `WHATSAPP_APP_SECRET` in `Frontend/next-storefront`. All WhatsApp API calls happen strictly on the Medusa backend.

---

## 2. Meta Developer Console Webhook Setup

1. Open your app in **Meta for Developers** → **WhatsApp** → **Configuration**.
2. Under **Webhook**, click **Edit** and enter:
   - **Callback URL:**
     - Production: `https://api.yourdomain.com/webhooks/whatsapp`
     - Local testing (using `ngrok` or `cloudflared`): `https://<your-ngrok-subdomain>.ngrok-free.app/webhooks/whatsapp` (forwarding to port `9000`)
   - **Verify Token:** `safina_wa_verify_2026` (same as `WHATSAPP_WEBHOOK_VERIFY_TOKEN`).
3. Click **Verify and Save**.
4. Under **Webhook fields**, click **Manage** and subscribe to **`messages`**.

---

## 3. 24-Hour Customer-Service Messaging Window & Template

Meta allows free-form WhatsApp messages only within **24 hours** after the recipient (`WHATSAPP_ADMIN_NUMBER`) last sent a message to your WhatsApp Business number:

- **Within 24h:** You receive rich formatted alerts with `REPLY 1001 <message>`.
- **After 24h:** Meta requires an approved **Utility Template** (or you can simply send `LIST` or `Hi` to your business WhatsApp number once a day to keep the 24h window open).
- To set up an automatic fallback template in **Meta WhatsApp Manager → Message Templates**:
  - Category: **Utility**
  - Name: `safina_support_alert` (Language: `en_US`)
  - Body:
    ```text
    Safina Live Support #{{1}} from {{2}}:
    "{{3}}"
    Reply with: REPLY {{1}} <your message>
    ```
  - Set `WHATSAPP_TEMPLATE_NAME=safina_support_alert` in `.env`.

---

## 4. Replying From Your WhatsApp

When a customer sends a message in the website's **Agent Support** tab, you will receive:
```text
*Safina Carpets — Live Support*
*Conversation:* #1001
*Customer:* Priya Sharma

*Message:*
"Is the 6x9 Persian rug available?"

_Reply with:_
REPLY 1001 <your message>
_(or swipe-reply directly to this message)_
```

You can reply in **any** of three ways:
1. **Command format:** `REPLY 1001 Yes, it is available and ready to ship!`
2. **Short format:** `1001 Yes, it is available!`
3. **Swipe-to-reply:** Swipe directly on that WhatsApp alert and type your reply (no ID needed).

Other admin commands on WhatsApp:
- `LIST` — shows your recent active conversations and their `#ID`s.
- `HELP` — shows available commands.
