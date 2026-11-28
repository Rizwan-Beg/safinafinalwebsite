import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_FAQS } from "../../../utils/cms-defaults"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const existing = await cmsService.listFaqItems({}, { order: { sort_order: "ASC" } })

  if (existing.length === 0) {
    return res.json({ faqs: DEFAULT_FAQS })
  }

  const activeFaqs = existing.filter((f: any) => f.is_active !== false)
  return res.json({ faqs: activeFaqs })
}
