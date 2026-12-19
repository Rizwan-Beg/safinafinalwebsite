import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getInventoryDashboard } from "../../../../utils/inventory-dashboard";

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const dashboard = await getInventoryDashboard(req.scope);
  const trackedItems = dashboard.items.filter((item: any) => item.isTracked);
  const lowStock = trackedItems
    .filter(
      (item: any) =>
        item.status === "low_stock" || item.status === "out_of_stock",
    )
    .sort((a: any, b: any) => a.availableQuantity - b.availableQuantity);
  const stockValue = [...trackedItems].sort(
    (a: any, b: any) => b.stockValue - a.stockValue,
  );

  return res.json({
    summary: dashboard.summary,
    generatedAt: new Date().toISOString(),
    lowStock,
    stockValue,
  });
};
