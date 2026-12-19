import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ChartBar, ArrowUpMini, ArrowDownMini } from "@medusajs/icons";
import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  Input,
  Table,
} from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

export const config = defineRouteConfig({
  label: "Analytics",
  icon: ChartBar,
});

function ChangeBadge({ change }: { change: number | null | undefined }) {
  if (change === null || change === undefined) return null;
  const isPositive = change >= 0;
  return (
    <Badge
      color={isPositive ? "green" : "red"}
      className="flex items-center gap-0.5 text-xs"
    >
      {isPositive ? <ArrowUpMini /> : <ArrowDownMini />}
      {Math.abs(change)}%
    </Badge>
  );
}

function SvgAreaChart({
  data,
  valueKey,
  color = "#7A0C13",
  label = "Value",
}: {
  data: Array<{ date: string; [k: string]: any }>;
  valueKey: string;
  color?: string;
  label?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!data || data.length === 0) {
    return (
      <Text className="text-ui-fg-subtle text-sm py-8 text-center">
        No data in this period.
      </Text>
    );
  }

  const width = 680;
  const height = 200;
  const padX = 28;
  const padY = 20;
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));

  const points = data.map((d, i) => {
    const x = padX + (i / Math.max(1, data.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((Number(d[valueKey]) || 0) / maxVal) * (height - padY * 2);
    return { x, y, item: d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - padY} L ${points[0].x} ${height - padY} Z`;

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
      >
        <defs>
          <linearGradient id={`grad-${valueKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => {
          const y = height - padY - t * (height - padY * 2);
          return (
            <line
              key={t}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
            />
          );
        })}
        <path d={areaPath} fill={`url(#grad-${valueKey})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {points.map((p, idx) => (
          <circle
            key={p.item.date}
            cx={p.x}
            cy={p.y}
            r={hoverIdx === idx ? 5 : 2.5}
            fill={color}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
      </svg>
      <div className="flex justify-between text-[11px] text-ui-fg-subtle px-2 mt-1">
        <span>{data[0]?.date}</span>
        {hovered ? (
          <span className="font-medium text-ui-fg-base">
            {hovered.item.date}: {label}{" "}
            {Number(hovered.item[valueKey] || 0).toLocaleString()}
          </span>
        ) : (
          <span>Hover points to inspect daily {label.toLowerCase()}</span>
        )}
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export default function AnalyticsAdminPage() {
  const [range, setRange] = useState("30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const queryParams =
    customStart && customEnd
      ? `startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`
      : `range=${range}`;

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-analytics", queryParams],
    queryFn: async () => {
      const res = await fetch(`/admin/analytics?${queryParams}`);
      return res.json();
    },
  });

  const { data: inventoryData } = useQuery({
    queryKey: ["inventory-dashboard"],
    queryFn: async () => {
      const res = await fetch("/admin/inventory/reports");
      return res.json();
    },
  });

  const kpis = data?.kpis || {};
  const inventory = inventoryData?.summary || {};
  const lowStockItems = inventoryData?.lowStock || [];
  const funnel = data?.funnel || {};
  const dailySeries = data?.dailySeries || [];
  const funnelMax = Math.max(1, funnel.visits || 1, funnel.orders || 1);

  const funnelSteps = [
    { label: "Storefront Visits", count: funnel.visits || 0 },
    { label: "Product Views", count: funnel.productViews || 0 },
    { label: "Added to Cart", count: funnel.addToCarts || 0 },
    { label: "Checkout Started", count: funnel.checkoutStarts || 0 },
    { label: "Orders Placed", count: funnel.orders || 0 },
  ];

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* Header + Date Filters */}
      <Container className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Store Analytics & Business Intelligence</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Real-time overview of sales, orders, traffic, conversion funnel,
            abandoned carts, and customer engagement.
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {["7d", "30d", "90d", "365d"].map((r) => (
            <Button
              key={r}
              size="small"
              variant={range === r && !customStart ? "primary" : "secondary"}
              onClick={() => {
                setCustomStart("");
                setCustomEnd("");
                setRange(r);
              }}
            >
              {r === "365d" ? "12M" : r.toUpperCase()}
            </Button>
          ))}
          <div className="flex items-center gap-1 ml-2">
            <Input
              type="date"
              size="small"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
            />
            <span className="text-xs text-ui-fg-subtle">to</span>
            <Input
              type="date"
              size="small"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
            />
          </div>
          <Button
            size="small"
            variant="secondary"
            onClick={() => refetch()}
            isLoading={isFetching}
          >
            Refresh
          </Button>
        </div>
      </Container>

      {isLoading ? (
        <Container className="p-8">
          <Text>Loading analytics...</Text>
        </Container>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Gross Sales
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">
                  {Number(kpis.revenue?.value || 0).toLocaleString()}
                </Heading>
                <ChangeBadge change={kpis.revenue?.change} />
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                vs previous period
              </Text>
            </Container>

            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Total Orders
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">{kpis.orders?.value || 0}</Heading>
                <ChangeBadge change={kpis.orders?.change} />
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                vs previous period
              </Text>
            </Container>

            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Avg Order Value
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">
                  {Number(kpis.aov?.value || 0).toLocaleString()}
                </Heading>
                <ChangeBadge change={kpis.aov?.change} />
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                per completed order
              </Text>
            </Container>

            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Sessions / Views
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">{kpis.sessions?.value || 0}</Heading>
                <ChangeBadge change={kpis.sessions?.change} />
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                {kpis.sessions?.pageViews || 0} total page views
              </Text>
            </Container>

            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Conversion Rate
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">{kpis.conversionRate?.value || 0}%</Heading>
                <ChangeBadge change={kpis.conversionRate?.change} />
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                Orders / Sessions
              </Text>
            </Container>

            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Abandoned Carts
              </Text>
              <div className="flex items-center justify-between">
                <Heading level="h2">{kpis.abandonedCarts?.count || 0}</Heading>
                <Badge color="orange">Active</Badge>
              </div>
              <Text className="text-[11px] text-ui-fg-muted">
                Value:{" "}
                {Number(kpis.abandonedCarts?.value || 0).toLocaleString()}
              </Text>
            </Container>
          </div>

          {/* Inventory KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Products Tracked
              </Text>
              <Heading level="h2">{inventory.totalProducts || 0}</Heading>
              <Text className="text-[11px] text-ui-fg-muted">
                {inventory.trackedVariants || 0} inventory variants
              </Text>
            </Container>
            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Units in Stock
              </Text>
              <Heading level="h2">{inventory.unitsInStock || 0}</Heading>
              <Text className="text-[11px] text-ui-fg-muted">
                Live quantity across locations
              </Text>
            </Container>
            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Stock Value
              </Text>
              <Heading level="h2">
                ₹{Number(inventory.inventoryValue || 0).toLocaleString("en-IN")}
              </Heading>
              <Text className="text-[11px] text-ui-fg-muted">
                Quantity × current selling price
              </Text>
            </Container>
            <Container className="p-4 space-y-2">
              <Text className="text-xs text-ui-fg-subtle uppercase tracking-wider">
                Low / Out of Stock
              </Text>
              <Heading level="h2">
                {(inventory.lowStockCount || 0) +
                  (inventory.outOfStockCount || 0)}
              </Heading>
              <Text className="text-[11px] text-ui-fg-muted">
                {inventory.outOfStockCount || 0} completely out of stock
              </Text>
            </Container>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Container className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <Heading level="h2">Sales Revenue Over Time</Heading>
                <Badge color="purple">{dailySeries.length} days</Badge>
              </div>
              <SvgAreaChart
                data={dailySeries}
                valueKey="revenue"
                color="#7A0C13"
                label="Revenue"
              />
            </Container>

            <Container className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <Heading level="h2">Storefront Traffic (Page Views)</Heading>
                <Badge color="blue">
                  {kpis.sessions?.pageViews || 0} views
                </Badge>
              </div>
              <SvgAreaChart
                data={dailySeries}
                valueKey="views"
                color="#2563eb"
                label="Views"
              />
            </Container>
          </div>

          {/* Inventory attention */}
          <Container className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <Heading level="h2">Inventory Attention</Heading>
              <Badge color={lowStockItems.length > 0 ? "orange" : "green"}>
                {lowStockItems.length} item(s)
              </Badge>
            </div>
            {lowStockItems.length === 0 ? (
              <Text className="text-ui-fg-subtle text-sm">
                All tracked products are above their low-stock threshold.
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>Product</Table.HeaderCell>
                    <Table.HeaderCell>Available</Table.HeaderCell>
                    <Table.HeaderCell>Threshold</Table.HeaderCell>
                    <Table.HeaderCell>Status</Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {lowStockItems.slice(0, 8).map((item: any) => (
                    <Table.Row key={item.id}>
                      <Table.Cell>
                        {item.productTitle}
                        {item.variantTitle ? ` · ${item.variantTitle}` : ""}
                      </Table.Cell>
                      <Table.Cell>{item.availableQuantity}</Table.Cell>
                      <Table.Cell>{item.threshold}</Table.Cell>
                      <Table.Cell>
                        <Badge
                          color={
                            item.status === "out_of_stock" ? "red" : "orange"
                          }
                        >
                          {item.status === "out_of_stock"
                            ? "Out of stock"
                            : "Low stock"}
                        </Badge>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </Container>

          {/* Conversion Funnel + Customer & Engagement */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Container className="lg:col-span-7 p-6 space-y-4">
              <Heading level="h2">Conversion Funnel</Heading>
              <div className="space-y-3">
                {funnelSteps.map((step, idx) => {
                  const pct = Math.min(
                    100,
                    Math.round((step.count / funnelMax) * 100),
                  );
                  return (
                    <div key={step.label} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span>
                          {idx + 1}. {step.label}
                        </span>
                        <span>
                          {step.count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-3 bg-ui-bg-subtle rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#7A0C13] rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Container>

            <Container className="lg:col-span-5 p-6 space-y-4">
              <Heading level="h2">Customers & Store Engagement</Heading>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-ui-border-base">
                  <Text className="text-xs text-ui-fg-subtle">
                    Total Customers
                  </Text>
                  <Heading level="h3">{kpis.newCustomers?.total || 0}</Heading>
                  <Text className="text-[11px] text-ui-fg-muted">
                    +{kpis.newCustomers?.value || 0} new in period
                  </Text>
                </div>
                <div className="p-3 rounded-lg border border-ui-border-base">
                  <Text className="text-xs text-ui-fg-subtle">
                    Repeat Customer Rate
                  </Text>
                  <Heading level="h3">
                    {kpis.newCustomers?.repeatRate || 0}%
                  </Heading>
                  <Text className="text-[11px] text-ui-fg-muted">
                    2+ orders
                  </Text>
                </div>
                <div className="p-3 rounded-lg border border-ui-border-base">
                  <Text className="text-xs text-ui-fg-subtle">
                    Consultations Booked
                  </Text>
                  <Heading level="h3">
                    {data?.engagement?.appointmentsTotal || 0}
                  </Heading>
                  <Text className="text-[11px] text-ui-fg-muted">
                    {data?.engagement?.appointmentsPending || 0} pending
                  </Text>
                </div>
                <div className="p-3 rounded-lg border border-ui-border-base">
                  <Text className="text-xs text-ui-fg-subtle">
                    AI Visualizations
                  </Text>
                  <Heading level="h3">
                    {data?.engagement?.visualizationsTotal || 0}
                  </Heading>
                  <Text className="text-[11px] text-ui-fg-muted">
                    {data?.engagement?.chatNeedsHuman || 0} chats need human
                  </Text>
                </div>
              </div>
            </Container>
          </div>

          {/* Product Performance & Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Container className="p-6 space-y-4">
              <Heading level="h2">Top-Selling Products</Heading>
              {(data?.topSellingProducts || []).length === 0 ? (
                <Text className="text-ui-fg-subtle text-sm">
                  No product sales recorded in this period.
                </Text>
              ) : (
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>Product</Table.HeaderCell>
                      <Table.HeaderCell>Units</Table.HeaderCell>
                      <Table.HeaderCell>Revenue</Table.HeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {data.topSellingProducts.map((p: any) => (
                      <Table.Row key={p.product_id}>
                        <Table.Cell className="font-medium">
                          {p.title}
                        </Table.Cell>
                        <Table.Cell>{p.units}</Table.Cell>
                        <Table.Cell>
                          {Number(p.revenue).toLocaleString()}
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              )}
            </Container>

            <Container className="p-6 space-y-4">
              <Heading level="h2">Top Wishlisted & Viewed</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Text className="text-xs font-medium uppercase text-ui-fg-subtle mb-2">
                    Most Wishlisted
                  </Text>
                  <div className="space-y-2">
                    {(data?.topWishlisted || [])
                      .slice(0, 5)
                      .map((item: any) => (
                        <div
                          key={item.product_id}
                          className="flex justify-between text-xs border-b border-ui-border-base pb-1"
                        >
                          <span className="truncate pr-2">{item.title}</span>
                          <Badge color="red">{item.count}</Badge>
                        </div>
                      ))}
                  </div>
                </div>
                <div>
                  <Text className="text-xs font-medium uppercase text-ui-fg-subtle mb-2">
                    Most Viewed
                  </Text>
                  <div className="space-y-2">
                    {(data?.topViewedProducts || [])
                      .slice(0, 5)
                      .map((item: any) => (
                        <div
                          key={item.product_id}
                          className="flex justify-between text-xs border-b border-ui-border-base pb-1"
                        >
                          <span className="truncate pr-2">{item.title}</span>
                          <Badge color="blue">{item.views}</Badge>
                        </div>
                      ))}
                  </div>
                </div>
              </div>

              {(data?.topSearches || []).length > 0 && (
                <div className="pt-2">
                  <Text className="text-xs font-medium uppercase text-ui-fg-subtle mb-2">
                    Top Search Queries
                  </Text>
                  <div className="flex flex-wrap gap-2">
                    {data.topSearches.map((s: any) => (
                      <Badge key={s.query} color="grey">
                        {s.query} ({s.count})
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </Container>
          </div>

          {/* Abandoned Carts */}
          <Container className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <Heading level="h2">Abandoned Carts</Heading>
              <Badge color="orange">
                {data?.abandonedCarts?.length || 0} recent
              </Badge>
            </div>
            {(data?.abandonedCarts || []).length === 0 ? (
              <Text className="text-ui-fg-subtle text-sm">
                No active abandoned carts found.
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>Customer / Email</Table.HeaderCell>
                    <Table.HeaderCell>Items</Table.HeaderCell>
                    <Table.HeaderCell>Estimated Value</Table.HeaderCell>
                    <Table.HeaderCell>Last Active</Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {data.abandonedCarts.map((c: any) => (
                    <Table.Row key={c.id}>
                      <Table.Cell>{c.email}</Table.Cell>
                      <Table.Cell>{c.itemCount}</Table.Cell>
                      <Table.Cell>
                        {c.currency} {Number(c.total).toLocaleString()}
                      </Table.Cell>
                      <Table.Cell>
                        {new Date(c.updatedAt).toLocaleString()}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </Container>
        </>
      )}
    </div>
  );
}
