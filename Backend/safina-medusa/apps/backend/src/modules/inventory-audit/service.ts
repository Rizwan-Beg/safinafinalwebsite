import { MedusaService } from "@medusajs/framework/utils";
import { InventoryAdjustment } from "./models/inventory-adjustment";

class InventoryAuditModuleService extends MedusaService({
  InventoryAdjustment,
}) {}

export default InventoryAuditModuleService;
