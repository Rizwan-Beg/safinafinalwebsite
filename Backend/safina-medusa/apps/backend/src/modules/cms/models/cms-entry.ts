import { model } from "@medusajs/framework/utils"

export const CmsEntry = model.define("cms_entry", {
  id: model.id().primaryKey(),
  namespace: model.text(), // e.g., "homepage", "navigation", "page", "policy", "settings"
  key: model.text(),       // e.g., "sections", "header", "footer", "about", "privacy-policy"
  title: model.text().nullable(),
  data: model.json().default({}),
  is_active: model.boolean().default(true),
  sort_order: model.number().default(0),
})

