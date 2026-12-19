import { model } from "@medusajs/framework/utils";

/**
 * An immutable record of a manual inventory change. The quantity itself
 * remains owned by Medusa's Inventory Module; this table is the audit trail
 * that makes stock-in and stock-out activity explainable to staff.
 */
export const InventoryAdjustment = model.define("inventory_adjustment", {
  id: model.id().primaryKey(),
  product_id: model.text(),
  variant_id: model.text(),
  inventory_item_id: model.text(),
  location_id: model.text(),
  product_title: model.text(),
  variant_title: model.text().nullable(),
  sku: model.text().nullable(),
  action: model.enum(["stock_in", "stock_out", "adjustment"]),
  quantity_change: model.number(),
  quantity_before: model.number(),
  quantity_after: model.number(),
  reason: model.text().nullable(),
  admin_user_id: model.text().nullable(),
});
