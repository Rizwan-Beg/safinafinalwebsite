const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, '../../node_modules/@medusajs/dashboard/dist');

// 1. Patch ESM chunk (used by medusa build)
const esmFile = path.join(distDir, 'chunk-4AKNAVPX.mjs');
if (fs.existsSync(esmFile)) {
  let content = fs.readFileSync(esmFile, 'utf8');
  if (!content.includes('QuickPriceCell')) {
    const helperCode = `
import { useState as useQpState, useEffect as useQpEffect } from "react";
import { jsxs as qpJsxs } from "react/jsx-runtime";

var QuickPriceCell = ({ product }) => {
  const [variants, setVariants] = useQpState([]);
  const [amounts, setAmounts] = useQpState({});
  const [saving, setSaving] = useQpState(false);
  const [saved, setSaved] = useQpState(false);
  const [dirty, setDirty] = useQpState(false);

  useQpEffect(() => {
    let active = true;
    fetch("/admin/quick-prices?product_id=" + encodeURIComponent(product.id))
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        const list = d?.product?.variants || [];
        setVariants(list);
        const map = {};
        list.forEach((v) => { map[v.id] = String(v.amount ?? 0); });
        setAmounts(map);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [product.id]);

  const handleSave = async (e) => {
    e.stopPropagation();
    if (saving || variants.length === 0) return;
    setSaving(true);
    try {
      const updates = variants.map((v) => ({
        variant_id: v.id,
        amount: Number(amounts[v.id] || 0),
      }));
      const res = await fetch("/admin/quick-prices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      if (res.ok) {
        setDirty(false);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } finally {
      setSaving(false);
    }
  };

  if (variants.length === 0) {
    return /* @__PURE__ */ jsx("span", { className: "text-ui-fg-muted text-xs", children: "..." });
  }

  return /* @__PURE__ */ qpJsxs("div", {
    className: "flex items-center gap-1.5 py-1",
    onClick: (e) => e.stopPropagation(),
    onMouseDown: (e) => e.stopPropagation(),
    onMouseUp: (e) => e.stopPropagation(),
    onPointerDown: (e) => e.stopPropagation(),
    onPointerUp: (e) => e.stopPropagation(),
    children: [
      /* @__PURE__ */ jsx("div", {
        className: "flex flex-col gap-1",
        children: variants.slice(0, 2).map((v) =>
          /* @__PURE__ */ qpJsxs("div", {
            className: "flex items-center gap-1",
            children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs text-ui-fg-subtle", children: "₹" }),
              /* @__PURE__ */ jsx("input", {
                type: "number",
                value: amounts[v.id] ?? "",
                onChange: (e) => {
                  const val = e.target.value;
                  setAmounts((prev) => ({ ...prev, [v.id]: val }));
                  setDirty(true);
                },
                onKeyDown: (e) => {
                  if (e.key === "Enter") handleSave(e);
                },
                className: "w-20 px-1.5 py-0.5 text-xs rounded border border-ui-border-base bg-ui-bg-field text-ui-fg-base focus:outline-none focus:border-ui-border-interactive"
              })
            ]
          }, v.id)
        )
      }),
      dirty && /* @__PURE__ */ jsx("button", {
        type: "button",
        onClick: handleSave,
        disabled: saving,
        className: "px-2 py-0.5 text-[11px] font-medium rounded bg-ui-button-inverted text-ui-fg-on-inverted hover:opacity-90",
        children: saving ? "..." : "Save"
      }),
      saved && !dirty && /* @__PURE__ */ jsx("span", {
        className: "text-[11px] text-emerald-600 font-medium",
        children: "✓"
      })
    ]
  });
};
`;

    const oldCol = `      columnHelper.accessor("sales_channels", {
        header: () => /* @__PURE__ */ jsx(SalesChannelHeader, {}),
        cell: ({ row }) => /* @__PURE__ */ jsx(SalesChannelsCell, { salesChannels: row.original.sales_channels })
      }),`;

    const newCol = `      columnHelper.display({
        id: "price_inr",
        header: () => /* @__PURE__ */ jsx("div", { className: "flex h-full w-full items-center", children: /* @__PURE__ */ jsx("span", { className: "truncate", children: "Price (₹ INR)" }) }),
        cell: ({ row }) => /* @__PURE__ */ jsx(QuickPriceCell, { product: row.original })
      }),`;

    if (content.includes(oldCol)) {
      content = content.replace(
        'var columnHelper = createColumnHelper();',
        helperCode + '\nvar columnHelper = createColumnHelper();'
      );
      content = content.replace(oldCol, newCol);
      fs.writeFileSync(esmFile, content, 'utf8');
      console.log('Patched chunk-4AKNAVPX.mjs with Price (₹ INR) column.');
    }
  } else {
    console.log('chunk-4AKNAVPX.mjs already patched.');
  }
}

// 2. Patch CJS bundle app.js (used by medusa develop & Vite dev server)
const cjsFile = path.join(distDir, 'app.js');
if (fs.existsSync(cjsFile)) {
  let cjs = fs.readFileSync(cjsFile, 'utf8');
  if (!cjs.includes('QuickPriceCellCjs')) {
    const cjsHelper = `
    var QuickPriceCellCjs = ({ product }) => {
      const [variants, setVariants] = (0, import_react43.useState)([]);
      const [amounts, setAmounts] = (0, import_react43.useState)({});
      const [saving, setSaving] = (0, import_react43.useState)(false);
      const [saved, setSaved] = (0, import_react43.useState)(false);
      const [dirty, setDirty] = (0, import_react43.useState)(false);

      (0, import_react43.useEffect)(() => {
        let active = true;
        fetch("/admin/quick-prices?product_id=" + encodeURIComponent(product.id))
          .then((r) => r.json())
          .then((d) => {
            if (!active) return;
            const list = d?.product?.variants || [];
            setVariants(list);
            const map = {};
            list.forEach((v) => { map[v.id] = String(v.amount ?? 0); });
            setAmounts(map);
          })
          .catch(() => {});
        return () => { active = false; };
      }, [product.id]);

      const handleSave = async (e) => {
        e.stopPropagation();
        if (saving || variants.length === 0) return;
        setSaving(true);
        try {
          const updates = variants.map((v) => ({
            variant_id: v.id,
            amount: Number(amounts[v.id] || 0),
          }));
          const res = await fetch("/admin/quick-prices", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ updates }),
          });
          if (res.ok) {
            setDirty(false);
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
          }
        } finally {
          setSaving(false);
        }
      };

      if (variants.length === 0) {
        return /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "text-ui-fg-muted text-xs", children: "..." });
      }

      return /* @__PURE__ */ (0, import_jsx_runtime51.jsxs)("div", {
        className: "flex items-center gap-1.5 py-1",
        onClick: (e) => e.stopPropagation(),
        onMouseDown: (e) => e.stopPropagation(),
        onMouseUp: (e) => e.stopPropagation(),
        onPointerDown: (e) => e.stopPropagation(),
        onPointerUp: (e) => e.stopPropagation(),
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("div", {
            className: "flex flex-col gap-1",
            children: variants.slice(0, 2).map((v) =>
              /* @__PURE__ */ (0, import_jsx_runtime51.jsxs)("div", {
                className: "flex items-center gap-1",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "text-xs text-ui-fg-subtle", children: "₹" }),
                  /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("input", {
                    type: "number",
                    value: amounts[v.id] ?? "",
                    onChange: (e) => {
                      const val = e.target.value;
                      setAmounts((prev) => ({ ...prev, [v.id]: val }));
                      setDirty(true);
                    },
                    onKeyDown: (e) => {
                      if (e.key === "Enter") handleSave(e);
                    },
                    className: "w-20 px-1.5 py-0.5 text-xs rounded border border-ui-border-base bg-ui-bg-field text-ui-fg-base focus:outline-none focus:border-ui-border-interactive"
                  })
                ]
              }, v.id)
            )
          }),
          dirty && /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("button", {
            type: "button",
            onClick: handleSave,
            disabled: saving,
            className: "px-2 py-0.5 text-[11px] font-medium rounded bg-ui-button-inverted text-ui-fg-on-inverted hover:opacity-90",
            children: saving ? "..." : "Save"
          }),
          saved && !dirty && /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", {
            className: "text-[11px] text-emerald-600 font-medium",
            children: "✓"
          })
        ]
      });
    };
`;

    const oldCjsCol = `          columnHelper.accessor("sales_channels", {
            header: () => /* @__PURE__ */ (0, import_jsx_runtime51.jsx)(SalesChannelHeader, {}),
            cell: ({ row }) => /* @__PURE__ */ (0, import_jsx_runtime51.jsx)(SalesChannelsCell, { salesChannels: row.original.sales_channels })
          }),`;

    const newCjsCol = `          columnHelper.display({
            id: "price_inr",
            header: () => /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("div", { className: "flex h-full w-full items-center", children: /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "truncate", children: "Price (₹ INR)" }) }),
            cell: ({ row }) => /* @__PURE__ */ (0, import_jsx_runtime51.jsx)(QuickPriceCellCjs, { product: row.original })
          }),`;

    if (cjs.includes(oldCjsCol)) {
      cjs = cjs.replace(
        '    columnHelper = (0, import_react_table2.createColumnHelper)();',
        cjsHelper + '\n    columnHelper = (0, import_react_table2.createColumnHelper)();'
      );
      cjs = cjs.replace(oldCjsCol, newCjsCol);
      fs.writeFileSync(cjsFile, cjs, 'utf8');
      console.log('Patched app.js with Price (₹ INR) column.');
    } else {
      console.log('Could not find sales_channels column in app.js');
    }
  } else {
    console.log('app.js already patched.');
  }
}
