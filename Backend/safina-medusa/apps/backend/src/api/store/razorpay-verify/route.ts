import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createOrderWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import crypto from "crypto";
import Razorpay from "razorpay";
import { decrementPurchasedInventory } from "../../../utils/inventory-sync";

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const {
    cart_id,
    razorpay_payment_id,
    razorpay_order_id,
    razorpay_signature,
    shipping_address: bodyShippingAddress,
  } = req.body as {
    cart_id: string;
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature?: string;
    shipping_address?: any;
  };

  if (!cart_id || !razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
    return res.status(400).json({
      error: "cart_id, razorpay_payment_id, razorpay_order_id, and razorpay_signature are required",
    });
  }

  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret || key_secret === "ENTER_YOUR_SECRET_HERE") {
    return res.status(503).json({ error: "Server payment configuration error" });
  }

  // Step 1: Constant-time HMAC verification
  const expectedSignature = crypto
    .createHmac("sha256", key_secret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  if (!safeCompareHex(expectedSignature, razorpay_signature)) {
    return res.status(400).json({ error: "Payment signature verification failed" });
  }

  try {
    const cartModule = req.scope.resolve(Modules.CART);
    const orderModule = req.scope.resolve(Modules.ORDER);

    // Step 2: Idempotency check (prevent duplicate orders from retries or webhook races)
    const recentOrders = await orderModule.listOrders(
      {},
      { take: 50, order: { created_at: "DESC" } }
    );
    const existingOrder = recentOrders.find(
      (o: any) =>
        o?.metadata?.cart_id === cart_id ||
        o?.metadata?.razorpay_payment_id === razorpay_payment_id
    );
    if (existingOrder) {
      return res.json({
        success: true,
        order_id: existingOrder.id,
        display_id: existingOrder.display_id,
      });
    }

    // Step 3: Retrieve authoritative cart
    let cart: any;
    try {
      cart = await cartModule.retrieveCart(cart_id, {
        relations: ["items", "shipping_address", "billing_address"],
      });
    } catch {
      return res.status(404).json({ error: "Cart not found" });
    }

    if (!cart || !cart.items || cart.items.length === 0) {
      return res.status(400).json({ error: "Cart is empty — cannot create an order" });
    }

    // Step 4: Verify captured/authorized Razorpay payment amount matches server cart total
    let subtotalRupees = 0;
    for (const item of cart.items) {
      subtotalRupees += (Number(item.unit_price) || 0) * Math.max(1, Number(item.quantity) || 1);
    }
    const taxRupees = Math.round(subtotalRupees * 0.05);
    const expectedPaise = Math.max(100, Math.round((subtotalRupees + taxRupees) * 100));

    try {
      const razorpay = new Razorpay({ key_id, key_secret });
      const payment = await razorpay.payments.fetch(razorpay_payment_id);
      if (payment.order_id !== razorpay_order_id) {
        return res.status(400).json({ error: "Payment order mismatch" });
      }
      if (Number(payment.amount) !== expectedPaise) {
        return res.status(400).json({ error: "Paid amount does not match cart total" });
      }
      if (payment.status !== "captured" && payment.status !== "authorized") {
        return res.status(400).json({ error: `Unexpected payment status: ${payment.status}` });
      }
    } catch (rpErr: any) {
      console.error("Razorpay payment lookup failed:", rpErr?.message || rpErr);
      return res.status(502).json({ error: "Unable to verify payment status with gateway" });
    }

    // Step 5: Only trust Medusa-verified auth_context or cart.customer_id
    const customerId = cart.customer_id || (req as any).auth_context?.actor_id || null;

    let email = cart.email;
    let customer: any = null;
    if (customerId) {
      try {
        const customerModule = req.scope.resolve(Modules.CUSTOMER);
        customer = await customerModule.retrieveCustomer(customerId);
        if (customer?.email) {
          email = customer.email;
        }
      } catch {
        // Ignore lookup errors
      }
    }

    if (!email || email === "guest@safinacarpets.com") {
      email = bodyShippingAddress?.email || cart.email || "customer@safinacarpets.com";
    }

    let currencyCode = cart.currency_code || "inr";
    if (!cart.currency_code && cart.region_id) {
      try {
        const regionModule = req.scope.resolve(Modules.REGION);
        const region = await regionModule.retrieveRegion(cart.region_id);
        if (region?.currency_code) {
          currencyCode = region.currency_code;
        }
      } catch {
        // Fallback to default inr
      }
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
      unit_price: Math.round((Number(item.unit_price) || 0) * 100),
      metadata: item.metadata ?? {},
    }));

    const addr = bodyShippingAddress || cart.shipping_address || {};
    const shippingAddress = {
      address_1: addr.address_1 || "Not provided",
      address_2: addr.address_2 || undefined,
      city: addr.city || "Not provided",
      province: addr.province || undefined,
      postal_code: addr.postal_code || "000000",
      country_code: (addr.country_code || "in").toLowerCase(),
      phone: addr.phone || undefined,
      first_name: addr.first_name || customer?.first_name || "Customer",
      last_name: addr.last_name || customer?.last_name || "Guest",
    };

    const { result } = await createOrderWorkflow(req.scope).run({
      input: {
        region_id: cart.region_id ?? undefined,
        customer_id: customerId ?? undefined,
        sales_channel_id: cart.sales_channel_id ?? undefined,
        email,
        currency_code: currencyCode,
        items,
        shipping_address: shippingAddress,
        billing_address: shippingAddress,
        metadata: {
          razorpay_payment_id,
          razorpay_order_id,
          cart_id,
          gst_rupees: taxRupees,
          paid_paise: expectedPaise,
          payment_status: "captured",
          source: "razorpay_custom_flow",
        },
      },
    });

    const order = result as any;

    await decrementPurchasedInventory(req.scope, items);

    try {
      await cartModule.deleteCarts([cart_id]);
    } catch (cartDeleteErr) {
      console.warn(`Could not delete cart ${cart_id}:`, cartDeleteErr);
    }

    return res.json({
      success: true,
      order_id: order?.id,
      display_id: order?.display_id,
    });
  } catch (error: any) {
    console.error("createOrderWorkflow failed:", error?.message);
    return res.status(500).json({ error: "Failed to create order" });
  }
};
