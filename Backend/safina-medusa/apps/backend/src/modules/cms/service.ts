import { MedusaService } from "@medusajs/framework/utils"
import { CmsEntry } from "./models/cms-entry"
import { FaqItem } from "./models/faq-item"
import { GuideChapter } from "./models/guide-chapter"

class CmsModuleService extends MedusaService({
  CmsEntry,
  FaqItem,
  GuideChapter,
}) {}

export default CmsModuleService

