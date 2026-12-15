import { Modules } from "@medusajs/framework/utils"

/**
 * Decrements Medusa inventory levels for purchased variants after an order is confirmed.
 * Clamps stocked_quantity at 0 so unique 1-of-1 rugs immediately become Sold Out.
 */
export async function decrementPurchasedInventory(
  scope: any,
  items: Array<{ variant_id?: string; quantity?: number }>
) {
  if (!Array.isArray(items) || items.length === 0) return

  try {
    const query = scope.resolve("query") as any
    const inventoryModule = scope.resolve(Modules.INVENTORY) as any

    for (const item of items) {
      if (!item?.variant_id) continue
      const qty = Math.max(1, Number(item.quantity) || 1)

      const { data: variants } = await query.graph({
        entity: "product_variant",
        fields: ["id", "manage_inventory", "inventory_items.inventory_item_id"],
        filters: { id: item.variant_id },
      })

      const variant = variants?.[0]
      if (!variant || !variant.manage_inventory) continue

      const invItemId = variant.inventory_items?.[0]?.inventory_item_id
      if (!invItemId) continue

      const levels = await inventoryModule.listInventoryLevels({
        inventory_item_id: invItemId,
      })

      let remaining = qty
      for (const lvl of levels || []) {
        if (remaining <= 0) break
        const currentStock = Number(lvl.stocked_quantity) || 0
        const decrement = Math.min(currentStock, remaining)
        if (decrement > 0) {
          await inventoryModule.adjustInventory(invItemId, lvl.location_id, -decrement)
          remaining -= decrement
        }
      }
    }
  } catch (err) {
    console.warn("Inventory decrement warning:", err)
  }
}
