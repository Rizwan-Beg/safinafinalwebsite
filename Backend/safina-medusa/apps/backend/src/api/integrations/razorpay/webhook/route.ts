import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createOrderWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import crypto from "crypto";
import { decrementPurchasedInventory } from "../../../../utils/inventory-sync";
import {
  claimPaymentExecution,
  computeCartPaymentTotals,
  markPaymentCompleted,
  markPaymentFailed,
  safeCompareHex,
} from "../../../../utils/payment-security";

/**
 * POST /integrations/razorpay/webhook
 * Mounted outside /store/* so Medusa's x-publishable-api-key middleware does not block Razorpay deliveries.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"] as string;

  if (!webhookSecret || webhookSecret === "ENTER_YOUR_SECRET_HERE") {
    return res.status(500).send("Webhook secret not configured");
  }

  if (!signature) {
    return res.status(400).send("Missing signature");
  }

  const rawBodyInput = (req as any).rawBody;
  if (!rawBodyInput) {
    return res.status(400).send("Raw request body unavailable for signature verification");
  }

  const rawBody = Buffer.isBuffer(rawBodyInput)
    ? rawBodyInput
    : Buffer.from(String(rawBodyInput), "utf8");

  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  if (!safeCompareHex(expectedSignature, signature)) {
    return res.status(400).send("Invalid signature");
  }

  const { event, payload } = (req.body || {}) as any;

  if (event === "payment.captured") {
    const payment = payload?.payment?.entity;
    const cart_id = payment?.notes?.cart_id;
    const razorpay_payment_id = payment?.id;
    const razorpay_order_id = payment?.order_id;

    if (!cart_id || cart_id === "direct_checkout" || !razorpay_payment_id || !razorpay_order_id) {
      return res.status(200).send("No actionable cart/payment identifiers");
    }

    if ((payment.currency || "").toUpperCase() !== "INR") {
      return res.status(400).send("Unexpected payment currency");
    }

    let lockClaimed = false;
    try {
      const cartModule = req.scope.resolve(Modules.CART);
      const orderModule = req.scope.resolve(Modules.ORDER);

      const claim = await claimPaymentExecution({
        razorpay_payment_id,
        cart_id,
        razorpay_order_id,
      });

      if (claim.state === "already_completed") {
        return res.status(200).send("Order already exists");
      }
      if (claim.state === "in_progress") {
        return res.status(200).send("Order processing in progress");
      }
      if (claim.state === "conflict") {
        return res.status(200).send("Cart already fulfilled by another payment");
      }
      lockClaimed = true;

      const recentOrders = await orderModule.listOrders(
        {},
        { take: 100, order: { created_at: "DESC" } }
      );
      const duplicateOrder = recentOrders.find(
        (o: any) =>
          o?.metadata?.cart_id === cart_id ||
          o?.metadata?.razorpay_payment_id === razorpay_payment_id
      );

      if (duplicateOrder) {
        await markPaymentCompleted(razorpay_payment_id, duplicateOrder.id, duplicateOrder.display_id);
        lockClaimed = false;
        return res.status(200).send("Order already exists");
      }

      let cart: any;
      try {
        cart = await cartModule.retrieveCart(cart_id, {
          relations: ["items", "shipping_address", "billing_address"],
        });
      } catch {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(200).send("Cart not found");
      }

      if (!cart || !cart.items?.length) {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(200).send("Cart empty or not found");
      }

      // Verify captured amount matches authoritative cart total + 5% GST
      const { subtotalRupees, taxRupees, totalRupees, expectedPaise } = computeCartPaymentTotals(cart);
      if (subtotalRupees <= 0 || Number(payment.amount) !== expectedPaise) {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        console.error(
          `[Razorpay Webhook] Amount mismatch for cart ${cart_id}: expected ${expectedPaise} paise, got ${payment.amount}`
        );
        return res.status(400).send("Payment amount mismatch");
      }

      const items = cart.items.map((item: any) => ({
        title: item.title || "Safina Carpet",
        subtitle: item.subtitle ?? undefined,
        thumbnail: item.thumbnail ?? undefined,
        variant_id: item.variant_id ?? undefined,
        product_id: item.product_id ?? undefined,
        product_title: item.product_title ?? undefined,
        product_handle: item.product_handle ?? undefined,
        variant_sku: item.variant_sku ?? undefined,
        variant_title: item.variant_title ?? undefined,
        quantity: Math.max(1, Number(item.quantity) || 1),
        unit_price: Math.round(Number(item.unit_price) || 0),
        metadata: item.metadata ?? {},
      }));

      const email = cart.email || payment.email || "customer@safinacarpets.com";
      const customerId = cart.customer_id ?? undefined;
      const currencyCode = (cart.currency_code || payment.currency || "inr").toLowerCase();

      const addr = cart.shipping_address || ({} as any);
      const safeAddress = {
        address_1: String(addr.address_1 || "Not provided").slice(0, 250),
        address_2: addr.address_2 ? String(addr.address_2).slice(0, 250) : undefined,
        city: String(addr.city || "Not provided").slice(0, 120),
        province: addr.province ? String(addr.province).slice(0, 120) : undefined,
        postal_code: String(addr.postal_code || "000000").slice(0, 20),
        country_code: String(addr.country_code || "in").slice(0, 4).toLowerCase(),
        phone: addr.phone || payment.contact || undefined,
        first_name: String(addr.first_name || "Customer").slice(0, 100),
        last_name: String(addr.last_name || "Guest").slice(0, 100),
      };

      const { result } = await createOrderWorkflow(req.scope).run({
        input: {
          region_id: cart.region_id ?? undefined,
          customer_id: customerId,
          sales_channel_id: cart.sales_channel_id ?? undefined,
          email,
          currency_code: currencyCode,
          items,
          shipping_address: safeAddress,
          billing_address: safeAddress,
          metadata: {
            razorpay_payment_id,
            razorpay_order_id,
            cart_id,
            price_unit: "inr_major",
            subtotal_rupees: subtotalRupees,
            gst_rupees: taxRupees,
            total_rupees: totalRupees,
            paid_paise: expectedPaise,
            source: "razorpay_webhook",
            payment_status: "captured",
          },
        },
      });

      const order = result as any;
      await markPaymentCompleted(razorpay_payment_id, order?.id, order?.display_id ?? null);
      lockClaimed = false;

      await decrementPurchasedInventory(req.scope, items);

      await cartModule.deleteCarts([cart_id]).catch(() => null);
    } catch (err) {
      if (lockClaimed) {
        await markPaymentFailed(razorpay_payment_id);
      }
      console.error("Webhook processing error:", err);
      return res.status(500).send("Transient webhook processing failure");
    }
  }

  return res.status(200).send("OK");
};
