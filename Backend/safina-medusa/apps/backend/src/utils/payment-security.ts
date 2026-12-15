import crypto from "crypto"
import { getSharedDbPool } from "./db-pool"

let lockTableInitPromise: Promise<void> | null = null

export function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
}

export function computeCartPaymentTotals(cart: any): {
  subtotalRupees: number
  taxRupees: number
  totalRupees: number
  expectedPaise: number
} {
  let subtotalRupees = 0
  for (const item of cart?.items || []) {
    const unitPrice = Number(item.unit_price) || 0
    const quantity = Math.max(1, Number(item.quantity) || 1)
    subtotalRupees += unitPrice * quantity
  }
  const taxRupees = Math.round(subtotalRupees * 0.05)
  const totalRupees = subtotalRupees + taxRupees
  const expectedPaise = Math.max(100, Math.round(totalRupees * 100))
  return { subtotalRupees, taxRupees, totalRupees, expectedPaise }
}

export async function ensurePaymentLocksTable(): Promise<void> {
  if (lockTableInitPromise) return lockTableInitPromise
  const run = async () => {
    const db = getSharedDbPool()
    await db.query(`
      CREATE TABLE IF NOT EXISTS razorpay_payment_locks (
        razorpay_payment_id TEXT PRIMARY KEY,
        cart_id TEXT UNIQUE NOT NULL,
        razorpay_order_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'processing'
          CHECK (status IN ('processing', 'completed', 'failed')),
        order_id TEXT,
        display_id INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_rp_locks_cart_id ON razorpay_payment_locks (cart_id);
    `)
  }
  lockTableInitPromise = run().catch((err) => {
    lockTableInitPromise = null
    throw err
  })
  return lockTableInitPromise
}

export type ClaimPaymentResult =
  | { state: "claimed" }
  | { state: "already_completed"; order_id: string; display_id: number | null }
  | { state: "in_progress" }
  | { state: "conflict"; reason: string }

/**
 * Atomically claims exclusive execution rights for creating an order from a Razorpay payment + cart.
 * Prevents TOCTOU double-orders and double-inventory decrements across concurrent verify/webhook calls.
 */
export async function claimPaymentExecution(params: {
  razorpay_payment_id: string
  cart_id: string
  razorpay_order_id: string
}): Promise<ClaimPaymentResult> {
  await ensurePaymentLocksTable()
  const db = getSharedDbPool()
  const client = await db.connect()

  try {
    await client.query("BEGIN")

    // Serialize concurrent checks for the same cart or payment using transaction-scoped advisory locks
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [params.cart_id])
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [params.razorpay_payment_id])

    const existingRes = await client.query(
      `SELECT razorpay_payment_id, cart_id, status, order_id, display_id, updated_at
       FROM razorpay_payment_locks
       WHERE razorpay_payment_id = $1 OR cart_id = $2
       FOR UPDATE`,
      [params.razorpay_payment_id, params.cart_id]
    )

    if (existingRes.rows.length > 0) {
      const row = existingRes.rows[0]
      if (row.razorpay_payment_id !== params.razorpay_payment_id || row.cart_id !== params.cart_id) {
        await client.query("ROLLBACK")
        return {
          state: "conflict",
          reason: "Cart or payment ID is already bound to another payment attempt",
        }
      }

      if (row.status === "completed" && row.order_id) {
        await client.query("COMMIT")
        return {
          state: "already_completed",
          order_id: row.order_id,
          display_id: row.display_id ?? null,
        }
      }

      const ageMs = Date.now() - new Date(row.updated_at).getTime()
      if (row.status === "processing" && ageMs < 2 * 60 * 1000) {
        await client.query("COMMIT")
        return { state: "in_progress" }
      }

      // Stale processing lock or previously failed attempt for the same payment+cart: reclaim
      await client.query(
        `UPDATE razorpay_payment_locks
         SET status = 'processing', razorpay_order_id = $3, updated_at = NOW()
         WHERE razorpay_payment_id = $1 AND cart_id = $2`,
        [params.razorpay_payment_id, params.cart_id, params.razorpay_order_id]
      )
      await client.query("COMMIT")
      return { state: "claimed" }
    }

    await client.query(
      `INSERT INTO razorpay_payment_locks (razorpay_payment_id, cart_id, razorpay_order_id, status)
       VALUES ($1, $2, $3, 'processing')`,
      [params.razorpay_payment_id, params.cart_id, params.razorpay_order_id]
    )
    await client.query("COMMIT")
    return { state: "claimed" }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

export async function markPaymentCompleted(
  razorpay_payment_id: string,
  order_id: string,
  display_id?: number | null
): Promise<void> {
  const db = getSharedDbPool()
  await db.query(
    `UPDATE razorpay_payment_locks
     SET status = 'completed', order_id = $2, display_id = $3, updated_at = NOW()
     WHERE razorpay_payment_id = $1`,
    [razorpay_payment_id, order_id, display_id ?? null]
  )
}

export async function markPaymentFailed(razorpay_payment_id: string): Promise<void> {
  const db = getSharedDbPool()
  await db.query(
    `UPDATE razorpay_payment_locks
     SET status = 'failed', updated_at = NOW()
     WHERE razorpay_payment_id = $1 AND status = 'processing'`,
    [razorpay_payment_id]
  ).catch(() => {})
}
