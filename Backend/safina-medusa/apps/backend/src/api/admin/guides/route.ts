import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_GUIDE_CHAPTERS } from "../../../utils/cms-defaults"

async function ensureSeeded(cmsService: any) {
  const existing = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })
  if (existing.length === 0) {
    const created: any[] = []
    for (const ch of DEFAULT_GUIDE_CHAPTERS) {
      created.push(await cmsService.createGuideChapters(ch))
    }
    return created
  }
  return existing
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const chapters = await ensureSeeded(cmsService)
  return res.json({ chapters })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const body = (req.body || {}) as {
    slug?: string
    title?: string
    hero_image?: string
    layouts?: any[]
    sort_order?: number
    is_active?: boolean
  }

  if (!body.title?.trim()) {
    return res.status(400).json({ message: "Chapter title is required" })
  }

  const existing = await cmsService.listGuideChapters()
  const slug =
    body.slug?.trim() ||
    body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")

  const chapter = await cmsService.createGuideChapters({
    slug,
    title: body.title.trim(),
    hero_image: body.hero_image || "",
    layouts: Array.isArray(body.layouts) ? body.layouts : [],
    sort_order: body.sort_order ?? existing.length,
    is_active: body.is_active ?? true,
  })

  const chapters = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })
  return res.json({ chapter, chapters, success: true })
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const body = (req.body || {}) as {
    id?: string
    items?: Array<{ id: string; sort_order: number }>
    slug?: string
    title?: string
    hero_image?: string
    layouts?: any[]
    sort_order?: number
    is_active?: boolean
  }

  if (Array.isArray(body.items)) {
    for (const item of body.items) {
      await cmsService.updateGuideChapters({ id: item.id, sort_order: item.sort_order })
    }
    const chapters = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })
    return res.json({ chapters, success: true })
  }

  if (!body.id) {
    return res.status(400).json({ message: "Chapter id is required" })
  }

  const updatePayload: Record<string, any> = { id: body.id }
  if (body.slug !== undefined) updatePayload.slug = body.slug
  if (body.title !== undefined) updatePayload.title = body.title
  if (body.hero_image !== undefined) updatePayload.hero_image = body.hero_image
  if (body.layouts !== undefined) updatePayload.layouts = body.layouts
  if (body.sort_order !== undefined) updatePayload.sort_order = body.sort_order
  if (body.is_active !== undefined) updatePayload.is_active = body.is_active

  const chapter = await cmsService.updateGuideChapters(updatePayload)
  const chapters = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })
  return res.json({ chapter, chapters, success: true })
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const { id } = req.query as { id?: string }
  if (!id) {
    return res.status(400).json({ message: "Chapter id is required" })
  }
  await cmsService.deleteGuideChapters(id)
  const chapters = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })
  return res.json({ chapters, success: true })
}
