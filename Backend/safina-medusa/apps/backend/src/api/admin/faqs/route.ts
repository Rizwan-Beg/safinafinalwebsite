import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_FAQS } from "../../../utils/cms-defaults"

async function ensureSeeded(cmsService: any) {
  const existing = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })
  if (existing.length === 0) {
    const created: any[] = []
    for (const item of DEFAULT_FAQS) {
      created.push(await cmsService.createFaqItems(item))
    }
    return created
  }
  return existing
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const faqs = await ensureSeeded(cmsService)
  return res.json({ faqs })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const body = (req.body || {}) as {
    question?: string
    answer?: string
    category?: string
    sort_order?: number
    is_active?: boolean
  }

  if (!body.question?.trim() || !body.answer?.trim()) {
    return res.status(400).json({ message: "Question and answer are required" })
  }

  const existing = await cmsService.listFaqItems()
  const faq = await cmsService.createFaqItems({
    question: body.question.trim(),
    answer: body.answer.trim(),
    category: body.category || "General",
    sort_order: body.sort_order ?? existing.length,
    is_active: body.is_active ?? true,
  })

  const faqs = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })
  return res.json({ faq, faqs, success: true })
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const body = (req.body || {}) as {
    id?: string
    items?: Array<{ id: string; sort_order: number }>
    question?: string
    answer?: string
    category?: string
    sort_order?: number
    is_active?: boolean
  }

  // Batch reorder support
  if (Array.isArray(body.items)) {
    for (const item of body.items) {
      await cmsService.updateFaqItems({ id: item.id, sort_order: item.sort_order })
    }
    const faqs = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })
    return res.json({ faqs, success: true })
  }

  if (!body.id) {
    return res.status(400).json({ message: "FAQ id is required" })
  }

  const updatePayload: Record<string, any> = { id: body.id }
  if (body.question !== undefined) updatePayload.question = body.question
  if (body.answer !== undefined) updatePayload.answer = body.answer
  if (body.category !== undefined) updatePayload.category = body.category
  if (body.sort_order !== undefined) updatePayload.sort_order = body.sort_order
  if (body.is_active !== undefined) updatePayload.is_active = body.is_active

  const faq = await cmsService.updateFaqItems(updatePayload)
  const faqs = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })
  return res.json({ faq, faqs, success: true })
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const { id } = req.query as { id?: string }
  if (!id) {
    return res.status(400).json({ message: "FAQ id is required" })
  }
  await cmsService.deleteFaqItems(id)
  const faqs = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })
  return res.json({ faqs, success: true })
}
