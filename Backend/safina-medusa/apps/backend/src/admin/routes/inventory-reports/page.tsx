import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ChartBar } from "@medusajs/icons";
import { Badge, Button, Container, Heading, Input, Table, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

export const config = defineRouteConfig({
  label: "Inventory Reports",
  icon: ChartBar,
});

const PAGE_SIZE = 50;

const formatMoney = (value: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value || 0);

const csvValue = (value: unknown) => {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

function downloadCsv(filename: string, rows: unknown[][]) {
  const blob = new Blob(
    [rows.map((row) => row.map(csvValue).join(",")).join("\n")],
    { type: "text/csv;charset=utf-8;" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function openFormattedReport(params: {
  title: string;
  generatedAt: string;
  summary: Record<string, any>;
  lowStock: any[];
  stockValue: any[];
  includeLowStock: boolean;
  includeStockValue: boolean;
}) {
  const {
    title,
    generatedAt,
    summary,
    lowStock,
    stockValue,
    includeLowStock,
    includeStockValue,
  } = params;

  const lowStockRows = lowStock
    .map(
      (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(item.productTitle)}</strong>${item.variantTitle ? `<br><span class="muted">${escapeHtml(item.variantTitle)}</span>` : ""}</td>
        <td>${escapeHtml(item.sku || "—")}</td>
        <td class="num">${escapeHtml(item.availableQuantity)}</td>
        <td class="num">${escapeHtml(item.threshold)}</td>
        <td><span class="badge ${item.status === "out_of_stock" ? "badge-red" : "badge-orange"}">${item.status === "out_of_stock" ? "Out of stock" : "Low stock"}</span></td>
      </tr>`,
    )
    .join("");

  const stockValueRows = stockValue
    .map(
      (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(item.productTitle)}</strong>${item.variantTitle ? `<br><span class="muted">${escapeHtml(item.variantTitle)}</span>` : ""}</td>
        <td>${escapeHtml(item.sku || "—")}</td>
        <td class="num">${escapeHtml(item.availableQuantity)}</td>
        <td class="num">${escapeHtml(formatMoney(item.unitPrice, item.currency))}</td>
        <td class="num"><strong>${escapeHtml(formatMoney(item.stockValue, item.currency))}</strong></td>
      </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} — Safina Carpets</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      margin: 0;
      padding: 28px 36px;
      background: #fff;
      font-size: 12px;
      line-height: 1.45;
    }
    .toolbar {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 18px;
    }
    .toolbar button {
      border: 1px solid #d4d4d8;
      background: #18181b;
      color: #fff;
      padding: 8px 16px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .toolbar button.secondary {
      background: #fff;
      color: #18181b;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #18181b;
      padding-bottom: 12px;
      margin-bottom: 20px;
    }
    .brand { font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: #71717a; }
    h1 { margin: 4px 0 0; font-size: 22px; }
    .meta { text-align: right; color: #52525b; font-size: 11px; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 24px;
    }
    .kpi {
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 12px 14px;
      background: #fafafa;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; }
    .kpi-value { font-size: 18px; font-weight: 700; margin-top: 4px; }
    h2 {
      font-size: 15px;
      margin: 22px 0 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid #e4e4e7;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border-bottom: 1px solid #e4e4e7;
      padding: 7px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f4f4f5;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #3f3f46;
    }
    .num { text-align: right; white-space: nowrap; }
    .muted { color: #71717a; font-size: 11px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .badge-orange { background: #ffedd5; color: #9a3412; }
    .empty { color: #71717a; font-style: italic; padding: 10px 0; }
    footer {
      margin-top: 28px;
      padding-top: 10px;
      border-top: 1px solid #e4e4e7;
      font-size: 10px;
      color: #71717a;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 0; }
      .toolbar { display: none; }
      .section-break { page-break-before: always; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="secondary" onclick="window.close()">Close</button>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>

  <header>
    <div>
      <div class="brand">Safina Carpets · Inventory Management</div>
      <h1>${escapeHtml(title)}</h1>
    </div>
    <div class="meta">
      <div><strong>Generated:</strong> ${escapeHtml(generatedAt)}</div>
      <div>Source: Live Medusa PostgreSQL Database</div>
    </div>
  </header>

  <section class="kpis">
    <div class="kpi">
      <div class="kpi-label">Total Products</div>
      <div class="kpi-value">${escapeHtml(summary.totalProducts || 0)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Units on Hand</div>
      <div class="kpi-value">${escapeHtml(summary.unitsInStock || 0)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Stock Value</div>
      <div class="kpi-value">${escapeHtml(formatMoney(summary.inventoryValue || 0))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Low / Out of Stock</div>
      <div class="kpi-value">${escapeHtml((summary.lowStockCount || 0) + (summary.outOfStockCount || 0))}</div>
    </div>
  </section>

  ${
    includeLowStock
      ? `<h2>Low-Stock Report (${lowStock.length} items)</h2>
         ${
           lowStock.length
             ? `<table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Product</th>
                      <th>SKU</th>
                      <th class="num">Available</th>
                      <th class="num">Threshold</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>${lowStockRows}</tbody>
                </table>`
             : `<p class="empty">No low-stock products match the current filter.</p>`
         }`
      : ""
  }

  ${
    includeStockValue
      ? `<h2 class="${includeLowStock ? "section-break" : ""}">Stock Value Report (${stockValue.length} items)</h2>
         ${
           stockValue.length
             ? `<table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Product</th>
                      <th>SKU</th>
                      <th class="num">Available</th>
                      <th class="num">Unit Price</th>
                      <th class="num">Stock Value</th>
                    </tr>
                  </thead>
                  <tbody>${stockValueRows}</tbody>
                </table>`
             : `<p class="empty">No tracked inventory matches the current filter.</p>`
         }`
      : ""
  }

  <footer>
    <span>Safina Carpets Admin Panel</span>
    <span>Confidential — Internal Inventory Report</span>
  </footer>
</body>
</html>`;

  const win = window.open("", "_blank");
  if (!win) {
    window.alert("Please allow pop-ups in your browser to view the printable report.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
}

export default function InventoryReportsPage() {
  const [search, setSearch] = useState("");
  const [lowPage, setLowPage] = useState(1);
  const [valPage, setValPage] = useState(1);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["inventory-reports"],
    queryFn: async () => {
      const response = await fetch("/admin/inventory/reports");
      if (!response.ok) throw new Error("Could not load inventory reports");
      return response.json();
    },
  });

  const summary = data?.summary || {};
  const lowStock = useMemo(() => {
    const list = data?.lowStock || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item: any) =>
      `${item.productTitle} ${item.variantTitle || ""} ${item.sku || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [data?.lowStock, search]);

  const stockValue = useMemo(() => {
    const list = data?.stockValue || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item: any) =>
      `${item.productTitle} ${item.variantTitle || ""} ${item.sku || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [data?.stockValue, search]);

  const lowTotalPages = Math.max(1, Math.ceil(lowStock.length / PAGE_SIZE));
  const pagedLowStock = lowStock.slice(
    (lowPage - 1) * PAGE_SIZE,
    lowPage * PAGE_SIZE,
  );

  const valTotalPages = Math.max(1, Math.ceil(stockValue.length / PAGE_SIZE));
  const pagedStockValue = stockValue.slice(
    (valPage - 1) * PAGE_SIZE,
    valPage * PAGE_SIZE,
  );

  const exportLowStock = () => {
    const rows = [
      [
        "Product",
        "Variant",
        "SKU",
        "Available units",
        "Stocked units",
        "Threshold",
        "Status",
      ],
      ...lowStock.map((item: any) => [
        item.productTitle,
        item.variantTitle || "",
        item.sku || "",
        item.availableQuantity,
        item.stockedQuantity,
        item.threshold,
        item.status === "out_of_stock" ? "Out of stock" : "Low stock",
      ]),
    ];
    downloadCsv("inventory-low-stock-report.csv", rows);
  };

  const exportStockValue = () => {
    const rows = [
      [
        "Product",
        "Variant",
        "SKU",
        "Available units",
        "Stocked units",
        "Unit price",
        "Stock value",
        "Currency",
        "Status",
      ],
      ...stockValue.map((item: any) => [
        item.productTitle,
        item.variantTitle || "",
        item.sku || "",
        item.availableQuantity,
        item.stockedQuantity,
        item.unitPrice,
        item.stockValue,
        item.currency,
        item.status,
      ]),
    ];
    downloadCsv("inventory-stock-value-report.csv", rows);
  };

  const generatedLabel = data?.generatedAt
    ? new Date(data.generatedAt).toLocaleString()
    : new Date().toLocaleString();

  const openLowStockReport = () =>
    openFormattedReport({
      title: "Low-Stock Report",
      generatedAt: generatedLabel,
      summary,
      lowStock,
      stockValue: [],
      includeLowStock: true,
      includeStockValue: false,
    });

  const openStockValueReport = () =>
    openFormattedReport({
      title: "Stock Value Report",
      generatedAt: generatedLabel,
      summary,
      lowStock: [],
      stockValue,
      includeLowStock: false,
      includeStockValue: true,
    });

  const openFullReport = () =>
    openFormattedReport({
      title: "Full Inventory Report",
      generatedAt: generatedLabel,
      summary,
      lowStock,
      stockValue,
      includeLowStock: true,
      includeStockValue: true,
    });

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Inventory Reports</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Live reports calculated from the current Medusa inventory levels and
            variant prices.
            {data?.generatedAt
              ? ` Generated: ${new Date(data.generatedAt).toLocaleString()}`
              : ""}
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            size="small"
            placeholder="Filter by product or SKU..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLowPage(1);
              setValPage(1);
            }}
            className="w-56"
          />
          <Button
            size="small"
            variant="secondary"
            isLoading={isFetching}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
          <Button
            size="small"
            variant="secondary"
            disabled={!lowStock.length}
            onClick={exportLowStock}
          >
            Export low-stock CSV
          </Button>
          <Button
            size="small"
            variant="secondary"
            disabled={!stockValue.length}
            onClick={exportStockValue}
          >
            Export stock value CSV
          </Button>
          <Button
            size="small"
            variant="primary"
            disabled={isLoading}
            onClick={openFullReport}
          >
            Generate Full Report (PDF)
          </Button>
        </div>
      </Container>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Total products
          </Text>
          <Heading level="h2" className="mt-2">
            {summary.totalProducts || 0}
          </Heading>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Units on hand
          </Text>
          <Heading level="h2" className="mt-2">
            {summary.unitsInStock || 0}
          </Heading>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Total stock value
          </Text>
          <Heading level="h2" className="mt-2">
            {formatMoney(summary.inventoryValue || 0)}
          </Heading>
        </Container>
        <Container className="p-4">
          <Text className="text-xs uppercase tracking-wider text-ui-fg-subtle">
            Low / out of stock
          </Text>
          <Heading level="h2" className="mt-2">
            {(summary.lowStockCount || 0) + (summary.outOfStockCount || 0)}
          </Heading>
        </Container>
      </div>

      <Container className="p-0 overflow-hidden">
        <div className="p-6 border-b border-ui-border-base flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading level="h2">Low-stock report ({lowStock.length})</Heading>
            <Text className="text-ui-fg-subtle text-sm mt-1">
              Items at or below their product low-stock threshold.
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button
              size="small"
              variant="secondary"
              disabled={!lowStock.length}
              onClick={openLowStockReport}
            >
              Generate Report (PDF)
            </Button>
            {lowTotalPages > 1 && (
              <>
                <Button
                  size="small"
                  variant="secondary"
                  disabled={lowPage <= 1}
                  onClick={() => setLowPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <span>
                  Page {lowPage} / {lowTotalPages}
                </span>
                <Button
                  size="small"
                  variant="secondary"
                  disabled={lowPage >= lowTotalPages}
                  onClick={() => setLowPage((p) => Math.min(lowTotalPages, p + 1))}
                >
                  Next
                </Button>
              </>
            )}
          </div>
        </div>
        {isLoading ? (
          <Text className="p-6">Loading report…</Text>
        ) : lowStock.length === 0 ? (
          <Text className="p-6 text-ui-fg-subtle">
            No low-stock products match the current filter.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>SKU</Table.HeaderCell>
                <Table.HeaderCell>Available</Table.HeaderCell>
                <Table.HeaderCell>Threshold</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {pagedLowStock.map((item: any) => (
                <Table.Row key={item.id}>
                  <Table.Cell>
                    {item.productTitle}
                    {item.variantTitle ? ` · ${item.variantTitle}` : ""}
                  </Table.Cell>
                  <Table.Cell>{item.sku || "—"}</Table.Cell>
                  <Table.Cell>{item.availableQuantity}</Table.Cell>
                  <Table.Cell>{item.threshold}</Table.Cell>
                  <Table.Cell>
                    <Badge
                      color={item.status === "out_of_stock" ? "red" : "orange"}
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

      <Container className="p-0 overflow-hidden">
        <div className="p-6 border-b border-ui-border-base flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading level="h2">Stock-value report ({stockValue.length})</Heading>
            <Text className="text-ui-fg-subtle text-sm mt-1">
              Quantity on hand multiplied by the current variant selling price.
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button
              size="small"
              variant="secondary"
              disabled={!stockValue.length}
              onClick={openStockValueReport}
            >
              Generate Report (PDF)
            </Button>
            {valTotalPages > 1 && (
              <>
                <Button
                  size="small"
                  variant="secondary"
                  disabled={valPage <= 1}
                  onClick={() => setValPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <span>
                  Page {valPage} / {valTotalPages}
                </span>
                <Button
                  size="small"
                  variant="secondary"
                  disabled={valPage >= valTotalPages}
                  onClick={() => setValPage((p) => Math.min(valTotalPages, p + 1))}
                >
                  Next
                </Button>
              </>
            )}
          </div>
        </div>
        {isLoading ? (
          <Text className="p-6">Loading report…</Text>
        ) : stockValue.length === 0 ? (
          <Text className="p-6 text-ui-fg-subtle">
            No tracked inventory matches the current filter.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>SKU</Table.HeaderCell>
                <Table.HeaderCell>Available</Table.HeaderCell>
                <Table.HeaderCell>Unit price</Table.HeaderCell>
                <Table.HeaderCell>Stock value</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {pagedStockValue.map((item: any) => (
                <Table.Row key={item.id}>
                  <Table.Cell>
                    {item.productTitle}
                    {item.variantTitle ? ` · ${item.variantTitle}` : ""}
                  </Table.Cell>
                  <Table.Cell>{item.sku || "—"}</Table.Cell>
                  <Table.Cell>{item.availableQuantity}</Table.Cell>
                  <Table.Cell>
                    {formatMoney(item.unitPrice, item.currency)}
                  </Table.Cell>
                  <Table.Cell className="font-medium">
                    {formatMoney(item.stockValue, item.currency)}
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
