import { model } from "@medusajs/framework/utils"

export const LeadSubmission = model.define("lead_submission", {
  id: model.id().primaryKey(),
  type: model.text(), // "contact" | "newsletter" | "quote"
  status: model.text().default("New"), // "New" | "In Progress" | "Quoted" | "Closed"
  name: model.text().nullable(),
  email: model.text(),
  phone: model.text().nullable(),
  subject: model.text().nullable(),
  message: model.text().nullable(),
  payload: model.json().nullable(), // stores Rug Studio specs, colorMappings, dimensions, etc.
})

