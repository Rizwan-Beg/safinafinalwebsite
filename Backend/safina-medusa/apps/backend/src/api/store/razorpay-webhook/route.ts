import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createOrderWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import crypto from "crypto";
import { decrementPurchasedInventory } from "../../../utils/inventory-sync";

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"] as string;

  if (!webhookSecret || webhookSecret === "ENTER_YOUR_SECRET_HERE") {
    return res.status(500).send("Webhook secret not configured");
  }

  if (!signature) {
    return res.status(400).send("Missing signature");
  }

  const rawBody = (req as any).rawBody
    ? Buffer.isBuffer((req as any).rawBody)
      ? (req as any).rawBody
      : Buffer.from(String((req as any).rawBody), "utf8")
    : Buffer.from(JSON.stringify(req.body || {}), "utf8");

  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  if (!safeCompareHex(expectedSignature, signature)) {
    return res.status(400).send("Invalid signature");
  }

  const { event, payload } = req.body as any;

  if (event === "payment.captured") {
    const payment = payload?.payment?.entity;
    const cart_id = payment?.notes?.cart_id;
    const razorpay_payment_id = payment?.id;
    const razorpay_order_id = payment?.order_id;

    if (!cart_id || cart_id === "direct_checkout") {
      return res.status(200).send("No cart_id found");
    }

    try {
      const cartModule = req.scope.resolve(Modules.CART);
      const orderModule = req.scope.resolve(Modules.ORDER);

      const recentOrders = await orderModule.listOrders(
        {},
        { take: 50, order: { created_at: "DESC" } }
      );
      const duplicateOrder = recentOrders.find(
        (o: any) =>
          o?.metadata?.cart_id === cart_id ||
          o?.metadata?.razorpay_payment_id === razorpay_payment_id
      );

      if (duplicateOrder) {
        return res.status(200).send("Order already exists");
      }

      const cart = await cartModule.retrieveCart(cart_id, {
        relations: ["items", "shipping_address", "billing_address"],
      });

      if (!cart || !cart.items?.length) {
        return res.status(200).send("Cart empty or not found");
      }

      const items = cart.items.map((item: any) => ({
        title: item.title || "Safina Carpet",
        quantity: Math.max(1, Number(item.quantity) || 1),
        unit_price: Math.round((Number(item.unit_price) || 0) * 100),
        thumbnail: item.thumbnail ?? undefined,
        variant_id: item.variant_id ?? undefined,
      }));

      const email = cart.email || payment.email || "customer@safinacarpets.com";
      const customerId = cart.customer_id ?? undefined;
      const currencyCode = (cart.currency_code || payment.currency || "inr").toLowerCase();

      const addr = cart.shipping_address || ({} as any);
      const safeAddress = {
        address_1: addr.address_1 || "Not provided",
        address_2: addr.address_2 || undefined,
        city: addr.city || "Not provided",
        province: addr.province || undefined,
        postal_code: addr.postal_code || "000000",
        country_code: (addr.country_code || "in").toLowerCase(),
        phone: addr.phone || payment.contact || undefined,
        first_name: addr.first_name || "Customer",
        last_name: addr.last_name || "Guest",
      };

      await createOrderWorkflow(req.scope).run({
        input: {
          region_id: cart.region_id ?? undefined,
          customer_id: customerId,
          email,
          currency_code: currencyCode,
          items,
          shipping_address: safeAddress,
          billing_address: safeAddress,
          metadata: {
            razorpay_payment_id,
            razorpay_order_id,
            cart_id,
            source: "razorpay_webhook",
            payment_status: "captured",
          },
        },
      });

      await decrementPurchasedInventory(req.scope, items);

      await cartModule.deleteCarts([cart_id]).catch(() => null);
    } catch (err) {
      console.error("Webhook processing error:", err);
    }
  }

  res.status(200).send("OK");
};
