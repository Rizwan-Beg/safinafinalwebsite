import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ArchiveBox, MinusMini, PlusMini } from "@medusajs/icons";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Table,
  Text,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

export const config = defineRouteConfig({
  label: "Inventory Control",
  icon: ArchiveBox,
});

type InventoryItem = {
  id: string;
  productId: string;
  productTitle: string;
  thumbnail: string | null;
  variantTitle: string | null;
  sku: string | null;
  isTracked: boolean;
  threshold: number;
  stockedQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  status: string;
  unitPrice: number;
  currency: string;
  stockValue: number;
  locations: Array<{ id: string; name: string; availableQuantity: number }>;
};

const formatMoney = (value: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value || 0);

function InventoryStatus({ status }: { status: string }) {
  if (status === "out_of_stock") return <Badge color="red">Out of stock</Badge>;
  if (status === "low_stock") return <Badge color="orange">Low stock</Badge>;
  if (status === "not_tracked") return <Badge color="grey">Not tracked</Badge>;
  return <Badge color="green">In stock</Badge>;
}

export default function InventoryControlPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<InventoryItem | null>(null);
  const [action, setAction] = useState<"stock_in" | "stock_out">("stock_in");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [locationId, setLocationId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["inventory-control"],
    queryFn: async () => {
      const response = await fetch("/admin/inventory");
      if (!response.ok) throw new Error("Could not load inventory");
      return response.json();
    },
  });

  const items = (data?.items || []) as InventoryItem[];
  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesStatus = status === "all" || item.status === status;
      const text =
        `${item.productTitle} ${item.variantTitle || ""} ${item.sku || ""}`.toLowerCase();
      return matchesStatus && (!term || text.includes(term));
    });
  }, [items, search, status]);

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Choose a product first");
      const response = await fetch("/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variant_id: selected.id,
          location_id: locationId || undefined,
          action,
          quantity: Number(quantity),
          reason,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json?.message || "Stock update failed");
      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory-control"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-reports"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-dashboard"] });
      setNotice(
        `Stock ${action === "stock_in" ? "received" : "issued"} successfully.`,
      );
      setSelected(null);
      setQuantity("");
      setReason("");
      setLocationId("");
    },
    onError: (error: Error) => setNotice(error.message),
  });

  const openAdjustment = (
    item: InventoryItem,
    nextAction: "stock_in" | "stock_out",
  ) => {
    setSelected(item);
    setAction(nextAction);
    setQuantity("");
    setReason("");
    setLocationId(item.locations[0]?.id || "");
    setNotice(null);
  };

  const summary = data?.summary || {};
  const adjustments = data?.adjustments || [];

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Inventory Control</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Receive stock, issue stock, and inspect a complete movement history.
            Quantities are stored in Medusa inventory.
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() =>
            queryClient.invalidateQueries({ queryKey: ["inventory-control"] })
          }
        >
          Refresh data
        </Button>
      </Container>

      {notice && (
        <Container className="p-4 flex items-center justify-between gap-4">
          <Text>{notice}</Text>
          <Button
            size="small"
            variant="transparent"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </Button>
        </Container>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Products
          </Text>
          <Heading level="h2" className="mt-2">
            {summary.totalProducts || 0}
          </Heading>
          <Text className="text-xs text-ui-fg-muted">
            {summary.trackedVariants || 0} tracked variants
          </Text>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Units in stock
          </Text>
          <Heading level="h2" className="mt-2">
            {summary.unitsInStock || 0}
          </Heading>
          <Text className="text-xs text-ui-fg-muted">
            Across all stock locations
          </Text>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Stock value
          </Text>
          <Heading level="h2" className="mt-2">
            {formatMoney(summary.inventoryValue || 0)}
          </Heading>
          <Text className="text-xs text-ui-fg-muted">
            Based on current variant prices
          </Text>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Needs attention
          </Text>
          <Heading level="h2" className="mt-2">
            {(summary.lowStockCount || 0) + (summary.outOfStockCount || 0)}
          </Heading>
          <Text className="text-xs text-ui-fg-muted">
            {summary.outOfStockCount || 0} out of stock
          </Text>
        </Container>
      </div>

      {selected && (
        <Container className="p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              <Heading level="h2">
                {action === "stock_in" ? "Receive stock" : "Issue stock"}
              </Heading>
              <Text className="text-ui-fg-subtle mt-1">
                {selected.productTitle}
                {selected.variantTitle
                  ? ` · ${selected.variantTitle}`
                  : ""} — {selected.availableQuantity} units available
              </Text>
            </div>
            <Button
              size="small"
              variant="transparent"
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
            <div>
              <Text className="text-xs font-medium mb-1">Quantity</Text>
              <Input
                min="1"
                type="number"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </div>
            <div>
              <Text className="text-xs font-medium mb-1">Stock location</Text>
              <select
                className="w-full h-9 rounded-md border border-ui-border-base bg-ui-bg-base px-3 text-sm"
                value={locationId}
                onChange={(event) => setLocationId(event.target.value)}
              >
                {selected.locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name} ({location.availableQuantity} available)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Text className="text-xs font-medium mb-1">
                Reason (optional)
              </Text>
              <Input
                value={reason}
                maxLength={500}
                placeholder="e.g. Supplier delivery"
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <Button
              size="small"
              disabled={!quantity || Number(quantity) <= 0}
              isLoading={adjustMutation.isPending}
              onClick={() => adjustMutation.mutate()}
            >
              Confirm {action === "stock_in" ? "Stock In" : "Stock Out"}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={() =>
                setAction(action === "stock_in" ? "stock_out" : "stock_in")
              }
            >
              Switch to {action === "stock_in" ? "Stock Out" : "Stock In"}
            </Button>
          </div>
        </Container>
      )}

      <Container className="p-0 overflow-hidden">
        <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-ui-border-base">
          <div>
            <Heading level="h2">Stock by product</Heading>
            <Text className="text-ui-fg-subtle text-sm mt-1">
              Low-stock threshold defaults to 5 units unless set on the product.
            </Text>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="w-56"
              placeholder="Search product or SKU"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {[
              { id: "all", label: "All" },
              { id: "low_stock", label: "Low stock" },
              { id: "out_of_stock", label: "Out of stock" },
            ].map((filter) => (
              <Button
                key={filter.id}
                size="small"
                variant={status === filter.id ? "primary" : "secondary"}
                onClick={() => setStatus(filter.id)}
              >
                {filter.label}
              </Button>
            ))}
          </div>
        </div>
        {isLoading ? (
          <Text className="p-6">Loading inventory…</Text>
        ) : filteredItems.length === 0 ? (
          <Text className="p-6 text-ui-fg-subtle">
            No products match this filter.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>SKU</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Available</Table.HeaderCell>
                <Table.HeaderCell>Threshold</Table.HeaderCell>
                <Table.HeaderCell>Stock value</Table.HeaderCell>
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {filteredItems.map((item) => (
                <Table.Row key={item.id}>
                  <Table.Cell>
                    <div className="flex items-center gap-3">
                      {item.thumbnail && (
                        <img
                          className="w-8 h-8 object-cover rounded"
                          src={item.thumbnail}
                          alt=""
                        />
                      )}
                      <div>
                        <div className="font-medium">{item.productTitle}</div>
                        {item.variantTitle && (
                          <div className="text-xs text-ui-fg-subtle">
                            {item.variantTitle}
                          </div>
                        )}
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-ui-fg-subtle">
                    {item.sku || "—"}
                  </Table.Cell>
                  <Table.Cell>
                    <InventoryStatus status={item.status} />
                  </Table.Cell>
                  <Table.Cell>
                    {item.isTracked
                      ? `${item.availableQuantity} / ${item.stockedQuantity}`
                      : "—"}
                  </Table.Cell>
                  <Table.Cell>
                    {item.isTracked ? item.threshold : "—"}
                  </Table.Cell>
                  <Table.Cell>
                    {item.isTracked
                      ? formatMoney(item.stockValue, item.currency)
                      : "—"}
                  </Table.Cell>
                  <Table.Cell>
                    {item.isTracked && (
                      <div className="flex gap-1 justify-end">
                        <Button
                          size="small"
                          variant="secondary"
                          onClick={() => openAdjustment(item, "stock_in")}
                        >
                          <PlusMini /> In
                        </Button>
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={item.availableQuantity <= 0}
                          onClick={() => openAdjustment(item, "stock_out")}
                        >
                          <MinusMini /> Out
                        </Button>
                      </div>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>

      <Container className="p-0 overflow-hidden">
        <div className="p-6 border-b border-ui-border-base">
          <Heading level="h2">Recent stock movements</Heading>
          <Text className="text-ui-fg-subtle text-sm mt-1">
            Every manual stock change is retained for review.
          </Text>
        </div>
        {adjustments.length === 0 ? (
          <Text className="p-6 text-ui-fg-subtle">
            No manual stock movements have been recorded yet.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>When</Table.HeaderCell>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>Action</Table.HeaderCell>
                <Table.HeaderCell>Change</Table.HeaderCell>
                <Table.HeaderCell>Balance</Table.HeaderCell>
                <Table.HeaderCell>Reason</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {adjustments.map((entry: any) => (
                <Table.Row key={entry.id}>
                  <Table.Cell className="text-xs text-ui-fg-subtle">
                    {new Date(entry.created_at).toLocaleString()}
                  </Table.Cell>
                  <Table.Cell>
                    {entry.product_title}
                    {entry.variant_title ? ` · ${entry.variant_title}` : ""}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge
                      color={
                        entry.action === "stock_in"
                          ? "green"
                          : entry.action === "stock_out"
                            ? "orange"
                            : "blue"
                      }
                    >
                      {entry.action.replace("_", " ")}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell
                    className={
                      entry.quantity_change > 0
                        ? "text-ui-tag-green-icon"
                        : "text-ui-tag-red-icon"
                    }
                  >
                    {entry.quantity_change > 0 ? "+" : ""}
                    {entry.quantity_change}
                  </Table.Cell>
                  <Table.Cell>
                    {entry.quantity_before} → {entry.quantity_after}
                  </Table.Cell>
                  <Table.Cell className="text-ui-fg-subtle">
                    {entry.reason || "—"}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>
    </div>
  );
}
