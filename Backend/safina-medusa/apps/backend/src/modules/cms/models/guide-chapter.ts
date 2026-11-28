import { model } from "@medusajs/framework/utils"

export const GuideChapter = model.define("guide_chapter", {
  id: model.id().primaryKey(),
  slug: model.text(),
  title: model.text(),
  hero_image: model.text().default(""),
  layouts: model.json().nullable(),
  sort_order: model.number().default(0),
  is_active: model.boolean().default(true),
})
