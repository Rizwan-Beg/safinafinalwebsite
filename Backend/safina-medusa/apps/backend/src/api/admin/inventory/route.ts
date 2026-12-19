import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { INVENTORY_AUDIT_MODULE } from "../../../modules/inventory-audit";
import { getInventoryDashboard } from "../../../utils/inventory-dashboard";

const ACTIONS = new Set(["stock_in", "stock_out", "adjustment"]);

function numberValue(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { q = "", status = "all" } = req.query as {
    q?: string;
    status?: string;
  };
  const [dashboard, auditService] = await Promise.all([
    getInventoryDashboard(req.scope),
    Promise.resolve(req.scope.resolve(INVENTORY_AUDIT_MODULE) as any),
  ]);

  const normalizedQuery = q.trim().toLowerCase();
  const items = dashboard.items.filter((item: any) => {
    const matchesStatus = status === "all" || item.status === status;
    const haystack =
      `${item.productTitle} ${item.variantTitle || ""} ${item.sku || ""}`.toLowerCase();
    return (
      matchesStatus && (!normalizedQuery || haystack.includes(normalizedQuery))
    );
  });

  const adjustments = await auditService.listInventoryAdjustments(
    {},
    {
      order: { created_at: "DESC" },
      take: 50,
    },
  );

  return res.json({
    ...dashboard,
    items,
    adjustments,
  });
};

/**
 * Adjusts the real Medusa inventory level first, then creates an audit record.
 * The available-quantity check keeps staff from issuing more stock than exists.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = (req.body || {}) as {
    variant_id?: string;
    location_id?: string;
    action?: string;
    quantity?: number;
    reason?: string;
  };

  const action = body.action || "";
  const quantity = Number(body.quantity);
  if (!body.variant_id || !ACTIONS.has(action)) {
    return res
      .status(400)
      .json({ message: "variant_id and a valid action are required" });
  }

  const isManualAdjustment = action === "adjustment";
  if (
    !Number.isFinite(quantity) ||
    !Number.isInteger(quantity) ||
    (isManualAdjustment ? quantity === 0 : quantity <= 0)
  ) {
    return res
      .status(400)
      .json({ message: "Quantity must be a whole non-zero number" });
  }

  const query = req.scope.resolve("query") as any;
  const inventoryService = req.scope.resolve(Modules.INVENTORY) as any;
  const auditService = req.scope.resolve(INVENTORY_AUDIT_MODULE) as any;

  const [{ data: variants }, { data: locations }] = await Promise.all([
    query.graph({
      entity: "product_variant",
      fields: [
        "id",
        "title",
        "sku",
        "manage_inventory",
        "product.id",
        "product.title",
        "inventory_items.inventory_item_id",
      ],
      filters: { id: body.variant_id },
    }),
    query.graph({ entity: "stock_location", fields: ["id", "name"] }),
  ]);

  const variant = variants?.[0];
  const inventoryItemId = variant?.inventory_items?.[0]?.inventory_item_id;
  if (!variant || !variant.manage_inventory || !inventoryItemId) {
    return res.status(400).json({
      message:
        "This variant is not connected to tracked inventory. Enable inventory tracking before adjusting stock.",
    });
  }

  const inventoryLevels = await inventoryService.listInventoryLevels(
    { inventory_item_id: inventoryItemId },
    { take: 100 },
  );
  const locationId =
    body.location_id || inventoryLevels?.[0]?.location_id || locations?.[0]?.id;
  if (
    !locationId ||
    !(locations || []).some((location: any) => location.id === locationId)
  ) {
    return res
      .status(400)
      .json({
        message: "Choose a valid stock location before adjusting stock",
      });
  }

  let level = inventoryLevels.find(
    (candidate: any) => candidate.location_id === locationId,
  );
  if (!level) {
    const created = await inventoryService.createInventoryLevels([
      {
        inventory_item_id: inventoryItemId,
        location_id: locationId,
        stocked_quantity: 0,
      },
    ]);
    level = Array.isArray(created) ? created[0] : created;
  }

  const beforeStocked = numberValue(level.stocked_quantity);
  const reservedQuantity = numberValue(level.reserved_quantity);
  const availableQuantity =
    level.available_quantity === undefined
      ? beforeStocked - reservedQuantity
      : numberValue(level.available_quantity);
  const delta =
    action === "stock_in"
      ? quantity
      : action === "stock_out"
        ? -quantity
        : quantity;

  if (delta < 0 && Math.abs(delta) > availableQuantity) {
    return res.status(400).json({
      message: `Only ${Math.max(0, availableQuantity)} units are available at this location; stock cannot become negative.`,
    });
  }

  const updatedLevel = await inventoryService.adjustInventory(
    inventoryItemId,
    locationId,
    delta,
  );
  const afterStocked = numberValue(updatedLevel.stocked_quantity);
  const actorId = (req as any).auth_context?.actor_id || null;
  const reason = body.reason?.trim().slice(0, 500) || null;

  const adjustment = await auditService.createInventoryAdjustments({
    product_id: variant.product?.id || "",
    variant_id: variant.id,
    inventory_item_id: inventoryItemId,
    location_id: locationId,
    product_title: variant.product?.title || "Untitled product",
    variant_title: variant.title || null,
    sku: variant.sku || null,
    action,
    quantity_change: delta,
    quantity_before: beforeStocked,
    quantity_after: afterStocked,
    reason,
    admin_user_id: actorId,
  });

  return res.status(201).json({ adjustment, inventoryLevel: updatedLevel });
};

/** Set the per-product threshold used by the low-stock report. */
export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const { product_id, threshold } = (req.body || {}) as {
    product_id?: string;
    threshold?: number;
  };
  const normalizedThreshold = Number(threshold);
  if (
    !product_id ||
    !Number.isInteger(normalizedThreshold) ||
    normalizedThreshold < 0
  ) {
    return res
      .status(400)
      .json({
        message:
          "product_id and a non-negative whole-number threshold are required",
      });
  }

  const query = req.scope.resolve("query") as any;
  const productService = req.scope.resolve(Modules.PRODUCT) as any;
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: product_id },
  });
  const product = products?.[0];
  if (!product) return res.status(404).json({ message: "Product not found" });

  const updated = await productService.updateProducts(product_id, {
    metadata: {
      ...(product.metadata || {}),
      inventory_threshold: normalizedThreshold,
    },
  });

  return res.json({ product: updated, threshold: normalizedThreshold });
};
