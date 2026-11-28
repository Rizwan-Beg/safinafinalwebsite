import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { LEAD_MODULE } from "../../../modules/lead"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const leadService = req.scope.resolve(LEAD_MODULE) as any
  const { type } = req.query as { type?: string }

  const filters: Record<string, any> = {}
  if (type && type !== "all") filters.type = type

  const leads = await leadService.listLeadSubmissions(filters, {
    order: { created_at: "DESC" },
    take: 500,
  })

  return res.json({ leads })
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const leadService = req.scope.resolve(LEAD_MODULE) as any
  const { id, status } = (req.body || {}) as { id?: string; status?: string }

  if (!id || !status) {
    return res.status(400).json({ message: "id and status are required" })
  }

  const lead = await leadService.updateLeadSubmissions({ id, status })
  return res.json({ lead, success: true })
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const leadService = req.scope.resolve(LEAD_MODULE) as any
  const { id } = req.query as { id?: string }
  if (!id) {
    return res.status(400).json({ message: "id is required" })
  }
  await leadService.deleteLeadSubmissions(id)
  return res.json({ success: true })
}
