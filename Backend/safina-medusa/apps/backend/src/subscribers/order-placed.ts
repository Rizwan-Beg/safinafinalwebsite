import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { Modules } from "@medusajs/framework/utils";
import { escapeHtml } from "../utils/email";

function isLegacyMinorUnitOrder(order: any): boolean {
  const meta = order?.metadata || {};
  return (
    meta.price_unit !== "inr_major" &&
    (meta.source === "razorpay_custom_flow" || meta.source === "razorpay_webhook")
  );
}

export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<any>) {
  const orderModuleService = container.resolve(Modules.ORDER);
  const logger = container.resolve("logger");

  const order = await orderModuleService.retrieveOrder(data.id, {
    relations: ["items", "shipping_address"],
  });

  const items = (order as any).items || [];
  const divisor = isLegacyMinorUnitOrder(order) ? 100 : 1;
  const rawTotal = Number((order as any).total || 0);
  const metaPaidPaise = Number((order as any).metadata?.paid_paise || 0);
  const totalRupees = metaPaidPaise > 0 ? Math.round(metaPaidPaise / 100) : Math.round(rawTotal / divisor);
  const gstRupees = Number((order as any).metadata?.gst_rupees || 0);

  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "info@safinacarpets.com";
  const senderName = process.env.BREVO_SENDER_NAME || "Safina Carpets";

  if (!brevoApiKey || brevoApiKey === "ENTER_YOUR_KEY_HERE") {
    logger.warn("⚠️ Brevo API key not configured. Skipping confirmation email.");
    return;
  }

  const firstName = order.shipping_address?.first_name || "";
  const lastName = order.shipping_address?.last_name || "";
  const recipientName = `${firstName} ${lastName}`.trim() || "Valued Customer";
  const safeFirstName = escapeHtml(firstName || "Valued Customer");

  const itemsHtml = items
    .map((item: any) => {
      const unitRupees = Math.round((Number(item.unit_price) || 0) / divisor);
      return `
    <tr>
      <td style="padding: 10px; border-bottom: 1px solid #eee;">${escapeHtml(item.title || "Safina Carpet")}</td>
      <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">${Math.max(1, Number(item.quantity) || 1)}</td>
      <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">₹${unitRupees.toLocaleString("en-IN")}</td>
    </tr>
  `;
    })
    .join("");

  const emailHtml = `
    <div style="font-family: 'Playfair Display', serif; max-width: 600px; margin: 0 auto; border: 1px solid #8b6d4b; padding: 40px; color: #1a1a1a;">
      <h1 style="color: #8b6d4b; text-align: center; text-transform: uppercase; letter-spacing: 4px;">Safina Carpets</h1>
      <p style="text-align: center; font-style: italic;">Heritage Masterpieces</p>
      <hr style="border: 0; border-top: 1px solid #8b6d4b; margin: 30px 0;">
      <h2>Order Confirmation</h2>
      <p>Dear ${safeFirstName},</p>
      <p>Your order <strong>#${escapeHtml(order.display_id)}</strong> has been successfully placed. We are now preparing your heritage selection for shipment.</p>
      
      <table style="width: 100%; border-collapse: collapse; margin: 30px 0;">
        <thead>
          <tr style="background-color: #f9f6f2;">
            <th style="padding: 10px; text-align: left;">Item</th>
            <th style="padding: 10px; text-align: center;">Qty</th>
            <th style="padding: 10px; text-align: right;">Price</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
        <tfoot>
          ${
            gstRupees > 0
              ? `<tr>
            <td colspan="2" style="padding: 12px 10px 4px; text-align: right; color: #555;">GST (5%)</td>
            <td style="padding: 12px 10px 4px; text-align: right; color: #555;">₹${Math.round(gstRupees).toLocaleString("en-IN")}</td>
          </tr>`
              : ""
          }
          <tr>
            <td colspan="2" style="padding: 12px 10px 10px; text-align: right; font-weight: bold;">Total (Incl. GST)</td>
            <td style="padding: 12px 10px 10px; text-align: right; font-weight: bold; color: #8b6d4b;">₹${totalRupees.toLocaleString("en-IN")}</td>
          </tr>
        </tfoot>
      </table>

      <div style="background-color: #f9f6f2; padding: 20px; border-radius: 4px;">
        <h3 style="margin-top: 0; color: #8b6d4b;">Shipping Address</h3>
        <p style="margin-bottom: 0;">
          ${escapeHtml(order.shipping_address?.address_1 || "")}<br>
          ${escapeHtml(order.shipping_address?.city || "")}${order.shipping_address?.province ? `, ${escapeHtml(order.shipping_address.province)}` : ""}<br>
          ${escapeHtml(order.shipping_address?.postal_code || "")}<br>
          India
        </p>
      </div>

      <p style="margin-top: 40px;">We will notify you once your carpet has been dispatched with tracking details.</p>
      <p>Best regards,<br><strong>The Safina Team</strong></p>
    </div>
  `;

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": brevoApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: order.email, name: recipientName }],
        subject: `Your Safina Heritage Masterpiece is Confirmed! (Order #${order.display_id})`,
        htmlContent: emailHtml,
      }),
    });

    if (response.ok) {
      logger.info(`✅ Confirmation email sent via Brevo for Order #${order.display_id}`);
    } else {
      const errData = await response.json().catch(() => ({}));
      logger.error(`❌ Brevo Email failed: ${JSON.stringify(errData)}`);
    }
  } catch (err: any) {
    logger.error(`❌ Email dispatch error: ${err?.message || err}`);
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
};
