import { Module } from "@medusajs/framework/utils";
import InventoryAuditModuleService from "./service";

export const INVENTORY_AUDIT_MODULE = "inventory_audit";

export default Module(INVENTORY_AUDIT_MODULE, {
  service: InventoryAuditModuleService,
});
