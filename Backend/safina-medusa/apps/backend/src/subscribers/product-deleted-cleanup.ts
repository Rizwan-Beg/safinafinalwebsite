import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { getSharedDbPool } from "../utils/db-pool"

/**
 * Cleans up orphaned inventory_item / inventory_level rows when a product is deleted
 * so Medusa Admin Inventory doesn't accumulate stale items from deleted products.
 */
export default async function productDeletedCleanupHandler({
  event: { data },
}: SubscriberArgs<{ id?: string }>) {
  if (!data?.id) return
  try {
    const db = getSharedDbPool()
    const orphanSubquery = `
      SELECT ii.id
      FROM inventory_item ii
      WHERE ii.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM product_variant_inventory_item pvii
          JOIN product_variant pv ON pv.id = pvii.variant_id
          JOIN product p ON p.id = pv.product_id
          WHERE pvii.inventory_item_id = ii.id
            AND pvii.deleted_at IS NULL
            AND pv.deleted_at IS NULL
            AND p.deleted_at IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM reservation_item ri
          WHERE ri.inventory_item_id = ii.id AND ri.deleted_at IS NULL
        )
    `
    await db.query(
      `UPDATE inventory_level SET deleted_at = NOW(), updated_at = NOW()
       WHERE deleted_at IS NULL AND inventory_item_id IN (${orphanSubquery})`
    )
    await db.query(
      `UPDATE product_variant_inventory_item SET deleted_at = NOW(), updated_at = NOW()
       WHERE deleted_at IS NULL AND inventory_item_id IN (${orphanSubquery})`
    )
    await db.query(
      `UPDATE inventory_item SET deleted_at = NOW(), updated_at = NOW()
       WHERE id IN (${orphanSubquery})`
    )
  } catch (err: any) {
    console.warn("Orphan inventory cleanup warning:", err?.message || err)
  }
}

export const config: SubscriberConfig = {
  event: "product.deleted",
}
