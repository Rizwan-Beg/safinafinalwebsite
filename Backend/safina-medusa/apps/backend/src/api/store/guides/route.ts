import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_GUIDE_CHAPTERS } from "../../../utils/cms-defaults"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const existing = await cmsService.listGuideChapters({}, { order: { sort_order: "ASC" } })

  if (existing.length === 0) {
    return res.json({ chapters: DEFAULT_GUIDE_CHAPTERS })
  }

  const activeChapters = existing.filter((c: any) => c.is_active !== false)
  return res.json({ chapters: activeChapters })
}
