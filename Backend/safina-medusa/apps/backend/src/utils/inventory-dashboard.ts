import { Modules } from "@medusajs/framework/utils";

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

function numberValue(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function resolveUnitPrice(prices: any[] = []): {
  amount: number;
  currency: string;
} {
  const inr = prices.find(
    (price) => price?.currency_code?.toLowerCase() === "inr",
  );
  const price = inr || prices[0];
  return {
    amount: numberValue(price?.amount),
    currency: (price?.currency_code || "inr").toUpperCase(),
  };
}

/**
 * Reads inventory from Medusa's Product and Inventory modules and returns the
 * compact view needed by the custom inventory pages and reports.
 */
export async function getInventoryDashboard(scope: any) {
  const query = scope.resolve("query") as any;
  const inventoryService = scope.resolve(Modules.INVENTORY) as any;

  const [{ data: variants }, { data: stockLocations }] = await Promise.all([
    query.graph({
      entity: "product_variant",
      fields: [
        "id",
        "title",
        "sku",
        "manage_inventory",
        "metadata",
        "product.id",
        "product.title",
        "product.thumbnail",
        "product.metadata",
        "inventory_items.inventory_item_id",
        "price_set.prices.amount",
        "price_set.prices.currency_code",
      ],
    }),
    query.graph({ entity: "stock_location", fields: ["id", "name"] }),
  ]);

  const inventoryItemIds = (variants || [])
    .flatMap((variant: any) =>
      (variant.inventory_items || []).map(
        (item: any) => item.inventory_item_id,
      ),
    )
    .filter(Boolean);

  const inventoryLevels = inventoryItemIds.length
    ? await inventoryService.listInventoryLevels(
        { inventory_item_id: inventoryItemIds },
        { take: 5000 },
      )
    : [];

  const levelsByItem = new Map<string, any[]>();
  for (const level of inventoryLevels || []) {
    const itemId = level.inventory_item_id;
    levelsByItem.set(itemId, [...(levelsByItem.get(itemId) || []), level]);
  }

  const locationNames = new Map(
    (stockLocations || []).map((location: any) => [location.id, location.name]),
  );

  const items = (variants || []).map((variant: any) => {
    const inventoryItemId =
      variant.inventory_items?.[0]?.inventory_item_id || null;
    const levels = inventoryItemId
      ? levelsByItem.get(inventoryItemId) || []
      : [];
    const stockedQuantity = levels.reduce(
      (sum: number, level: any) => sum + numberValue(level.stocked_quantity),
      0,
    );
    const reservedQuantity = levels.reduce(
      (sum: number, level: any) => sum + numberValue(level.reserved_quantity),
      0,
    );
    const availableQuantity = levels.reduce(
      (sum: number, level: any) =>
        sum +
        (level.available_quantity === undefined
          ? numberValue(level.stocked_quantity) -
            numberValue(level.reserved_quantity)
          : numberValue(level.available_quantity)),
      0,
    );
    const thresholdValue = Number(
      variant.metadata?.inventory_threshold ??
        variant.product?.metadata?.inventory_threshold,
    );
    const threshold =
      Number.isFinite(thresholdValue) && thresholdValue >= 0
        ? thresholdValue
        : DEFAULT_LOW_STOCK_THRESHOLD;
    const isTracked = Boolean(variant.manage_inventory && inventoryItemId);
    const unitPrice = resolveUnitPrice(variant.price_set?.prices || []);

    let status = "not_tracked";
    if (isTracked && availableQuantity <= 0) status = "out_of_stock";
    else if (isTracked && availableQuantity <= threshold) status = "low_stock";
    else if (isTracked) status = "in_stock";

    return {
      id: variant.id,
      productId: variant.product?.id || "",
      productTitle: variant.product?.title || "Untitled product",
      thumbnail: variant.product?.thumbnail || null,
      variantTitle: variant.title || null,
      sku: variant.sku || null,
      inventoryItemId,
      isTracked,
      threshold,
      stockedQuantity,
      reservedQuantity,
      availableQuantity,
      status,
      unitPrice: unitPrice.amount,
      currency: unitPrice.currency,
      stockValue: Math.round(stockedQuantity * unitPrice.amount * 100) / 100,
      locations: levels.map((level: any) => ({
        id: level.location_id,
        name: locationNames.get(level.location_id) || "Unnamed location",
        stockedQuantity: numberValue(level.stocked_quantity),
        reservedQuantity: numberValue(level.reserved_quantity),
        availableQuantity:
          level.available_quantity === undefined
            ? numberValue(level.stocked_quantity) -
              numberValue(level.reserved_quantity)
            : numberValue(level.available_quantity),
      })),
    };
  });

  const trackedItems = items.filter((item: any) => item.isTracked);
  const summary = {
    totalProducts: new Set(
      items.map((item: any) => item.productId).filter(Boolean),
    ).size,
    trackedVariants: trackedItems.length,
    unitsInStock: trackedItems.reduce(
      (sum: number, item: any) => sum + item.stockedQuantity,
      0,
    ),
    inventoryValue:
      Math.round(
        trackedItems.reduce(
          (sum: number, item: any) => sum + item.stockValue,
          0,
        ) * 100,
      ) / 100,
    lowStockCount: trackedItems.filter(
      (item: any) => item.status === "low_stock",
    ).length,
    outOfStockCount: trackedItems.filter(
      (item: any) => item.status === "out_of_stock",
    ).length,
  };

  return { items, summary, locations: stockLocations || [] };
}
