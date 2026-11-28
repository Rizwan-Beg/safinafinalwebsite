import { model } from "@medusajs/framework/utils"

export const StorefrontEvent = model.define("storefront_event", {
  id: model.id().primaryKey(),
  event_type: model.text(), // page_view | product_view | add_to_cart | checkout_start | search | visualizer_use
  session_id: model.text(),
  customer_id: model.text().nullable(),
  path: model.text().nullable(),
  product_id: model.text().nullable(),
  product_title: model.text().nullable(),
  search_query: model.text().nullable(),
  metadata: model.json().nullable(),
})

