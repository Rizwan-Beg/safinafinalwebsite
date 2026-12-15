import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createOrderWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import crypto from "crypto";
import Razorpay from "razorpay";
import { decrementPurchasedInventory } from "../../../utils/inventory-sync";
import {
  claimPaymentExecution,
  computeCartPaymentTotals,
  markPaymentCompleted,
  markPaymentFailed,
  safeCompareHex,
} from "../../../utils/payment-security";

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

  if (
    !cart_id ||
    typeof cart_id !== "string" ||
    !razorpay_payment_id ||
    typeof razorpay_payment_id !== "string" ||
    !razorpay_order_id ||
    typeof razorpay_order_id !== "string" ||
    !razorpay_signature ||
    typeof razorpay_signature !== "string"
  ) {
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

  let lockClaimed = false;
  try {
    const cartModule = req.scope.resolve(Modules.CART);
    const orderModule = req.scope.resolve(Modules.ORDER);

    // Step 2: Atomic DB lock & idempotency claim (prevents TOCTOU race across retries/webhooks)
    const claim = await claimPaymentExecution({
      razorpay_payment_id,
      cart_id,
      razorpay_order_id,
    });

    if (claim.state === "already_completed") {
      return res.json({
        success: true,
        order_id: claim.order_id,
        display_id: claim.display_id,
      });
    }
    if (claim.state === "in_progress") {
      return res.status(409).json({
        error: "Order creation is already in progress for this payment. Please wait a moment.",
      });
    }
    if (claim.state === "conflict") {
      return res.status(409).json({ error: claim.reason });
    }
    lockClaimed = true;

    // Fallback check against pre-lock legacy orders
    const recentOrders = await orderModule.listOrders(
      {},
      { take: 100, order: { created_at: "DESC" } }
    );
    const existingOrder = recentOrders.find(
      (o: any) =>
        o?.metadata?.cart_id === cart_id ||
        o?.metadata?.razorpay_payment_id === razorpay_payment_id
    );
    if (existingOrder) {
      await markPaymentCompleted(razorpay_payment_id, existingOrder.id, existingOrder.display_id);
      lockClaimed = false;
      return res.json({
        success: true,
        order_id: existingOrder.id,
        display_id: existingOrder.display_id,
      });
    }

    // Step 3: Retrieve authoritative cart & check ownership
    let cart: any;
    try {
      cart = await cartModule.retrieveCart(cart_id, {
        relations: ["items", "shipping_address", "billing_address"],
      });
    } catch {
      await markPaymentFailed(razorpay_payment_id);
      lockClaimed = false;
      return res.status(404).json({ error: "Cart not found" });
    }

    if (!cart || !cart.items || cart.items.length === 0) {
      await markPaymentFailed(razorpay_payment_id);
      lockClaimed = false;
      return res.status(400).json({ error: "Cart is empty — cannot create an order" });
    }

    const actorId = (req as any).auth_context?.actor_id;
    if (cart.customer_id && actorId !== cart.customer_id) {
      await markPaymentFailed(razorpay_payment_id);
      lockClaimed = false;
      return res.status(403).json({ error: "You do not have permission to complete this cart" });
    }

    // Step 4: Verify captured/authorized Razorpay payment matches cart, currency, and cart_id binding
    const { subtotalRupees, taxRupees, totalRupees, expectedPaise } = computeCartPaymentTotals(cart);
    if (subtotalRupees <= 0) {
      await markPaymentFailed(razorpay_payment_id);
      lockClaimed = false;
      return res.status(400).json({ error: "Invalid cart total" });
    }

    try {
      const razorpay = new Razorpay({ key_id, key_secret });
      const payment = await razorpay.payments.fetch(razorpay_payment_id);
      if (payment.order_id !== razorpay_order_id) {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(400).json({ error: "Payment order mismatch" });
      }
      if ((payment.currency || "").toUpperCase() !== "INR") {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(400).json({ error: "Unexpected payment currency" });
      }
      if (payment.notes?.cart_id && payment.notes.cart_id !== cart_id) {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(400).json({ error: "Payment cart mismatch" });
      }
      if (Number(payment.amount) !== expectedPaise) {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(400).json({ error: "Paid amount does not match cart total" });
      }
      if (payment.status !== "captured" && payment.status !== "authorized") {
        await markPaymentFailed(razorpay_payment_id);
        lockClaimed = false;
        return res.status(400).json({ error: `Unexpected payment status: ${payment.status}` });
      }
    } catch (rpErr: any) {
      await markPaymentFailed(razorpay_payment_id);
      lockClaimed = false;
      console.error("Razorpay payment lookup failed:", rpErr?.message || rpErr);
      return res.status(502).json({ error: "Unable to verify payment status with gateway" });
    }

    // Step 5: Only trust Medusa-verified auth_context or cart.customer_id
    const customerId = cart.customer_id || actorId || null;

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

    // Store unit_price in major currency units (rupees) matching Medusa v2 & cart prices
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

    const addr = bodyShippingAddress || cart.shipping_address || {};
    const shippingAddress = {
      address_1: String(addr.address_1 || "Not provided").slice(0, 250),
      address_2: addr.address_2 ? String(addr.address_2).slice(0, 250) : undefined,
      city: String(addr.city || "Not provided").slice(0, 120),
      province: addr.province ? String(addr.province).slice(0, 120) : undefined,
      postal_code: String(addr.postal_code || "000000").slice(0, 20),
      country_code: String(addr.country_code || "in").slice(0, 4).toLowerCase(),
      phone: addr.phone ? String(addr.phone).slice(0, 30) : undefined,
      first_name: String(addr.first_name || customer?.first_name || "Customer").slice(0, 100),
      last_name: String(addr.last_name || customer?.last_name || "Guest").slice(0, 100),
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
          price_unit: "inr_major",
          subtotal_rupees: subtotalRupees,
          gst_rupees: taxRupees,
          total_rupees: totalRupees,
          paid_paise: expectedPaise,
          payment_status: "captured",
          source: "razorpay_custom_flow",
        },
      },
    });

    const order = result as any;

    await markPaymentCompleted(razorpay_payment_id, order?.id, order?.display_id ?? null);
    lockClaimed = false;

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
    if (lockClaimed) {
      await markPaymentFailed(razorpay_payment_id);
    }
    console.error("createOrderWorkflow failed:", error?.message);
    return res.status(500).json({ error: "Failed to create order" });
  }
};
