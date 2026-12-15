import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import Razorpay from "razorpay";
import { computeCartPaymentTotals } from "../../../utils/payment-security";

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const { cart_id } = req.body as { cart_id?: string };

    if (!cart_id || typeof cart_id !== "string" || cart_id.length > 128) {
      return res.status(400).json({ error: "cart_id is required to create a payment order" });
    }

    const cartModule = req.scope.resolve(Modules.CART);
    let cart: any;
    try {
      cart = await cartModule.retrieveCart(cart_id, {
        relations: ["items"],
      });
    } catch {
      return res.status(404).json({ error: "Cart not found" });
    }

    if (!cart || !cart.items || cart.items.length === 0) {
      return res.status(400).json({ error: "Cart is empty or not found" });
    }

    // Prevent IDOR on authenticated customer carts
    const actorId = (req as any).auth_context?.actor_id;
    if (cart.customer_id && actorId !== cart.customer_id) {
      return res.status(403).json({ error: "You do not have permission to access this cart" });
    }

    const { subtotalRupees, expectedPaise } = computeCartPaymentTotals(cart);

    if (subtotalRupees <= 0) {
      return res.status(400).json({ error: "Invalid cart total" });
    }

    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;

    if (!key_id || key_id === "ENTER_YOUR_KEY_HERE" || !key_secret || key_secret === "ENTER_YOUR_SECRET_HERE") {
      return res.status(503).json({
        error: "Online payment is temporarily unavailable. Please try again later.",
      });
    }

    const razorpay = new Razorpay({ key_id, key_secret });
    const order = await razorpay.orders.create({
      amount: expectedPaise,
      currency: "INR",
      receipt: `rcpt_${cart_id.slice(-8)}`,
      notes: {
        cart_id,
      },
    });

    res.json({ order_id: order.id, amount: expectedPaise, currency: "INR", key_id });
  } catch (err: any) {
    console.error("Razorpay order creation failed:", err?.message || err);
    res.status(500).json({ error: "Failed to initialize payment order" });
  }
};
