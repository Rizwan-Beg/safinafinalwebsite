import { MedusaService } from "@medusajs/framework/utils"
import { LeadSubmission } from "./models/lead-submission"

class LeadModuleService extends MedusaService({
  LeadSubmission,
}) {}

export default LeadModuleService

