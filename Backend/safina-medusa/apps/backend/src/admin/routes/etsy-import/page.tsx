import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ArrowUpTray } from "@medusajs/icons"
import { Container, Button, Switch, Label } from "@medusajs/ui"
import { useState } from "react"
import type { ParsedEtsyRug } from "../../../utils/etsy-csv-parser"

export const config = defineRouteConfig({
  label: "Etsy Importer",
  icon: ArrowUpTray,
})

const MATERIAL_OPTIONS = ["Wool", "Silk", "Cotton", "Jute", "Synthetic", "Blend"]
const TECHNIQUE_OPTIONS = ["Hand-Knotted", "Hand-Tufted", "Flatweave", "Handloom", "Machine-Made"]
const SHAPE_OPTIONS = ["Rectangle", "Round", "Runner", "Square", "Oval"]
const PATTERN_OPTIONS = ["Traditional", "Tribal", "Geometric", "Floral", "Solid", "Modern"]

export default function EtsyImporterPage() {
  const [fileName, setFileName] = useState<string>("")
  const [items, setItems] = useState<ParsedEtsyRug[]>([])
  const [publishOnImport, setPublishOnImport] = useState<boolean>(true)
  const [isParsing, setIsParsing] = useState<boolean>(false)
  const [isImporting, setIsImporting] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string>("")
  const [importSummary, setImportSummary] = useState<{
    importedCount: number
    skippedCount: number
    errors: Array<{ title: string; message: string }>
  } | null>(null)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setFileName(file.name)
    setErrorMsg("")
    setImportSummary(null)
    setIsParsing(true)

    try {
      const csvText = await file.text()
      const res = await fetch("/admin/etsy-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", csvText }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.message || "Failed to parse Etsy CSV")
      }
      setItems(data.items || [])
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not parse CSV file")
      setItems([])
    } finally {
      setIsParsing(false)
      e.target.value = ""
    }
  }

  const updateItemField = (index: number, patch: Partial<ParsedEtsyRug>) => {
    setItems((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)))
  }

  const handleImport = async () => {
    if (items.length === 0) return
    setIsImporting(true)
    setErrorMsg("")
    setImportSummary(null)

    try {
      const res = await fetch("/admin/etsy-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "import",
          items,
          publish: publishOnImport,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.message || "Failed to import rugs")
      }
      setImportSummary({
        importedCount: data.importedCount ?? 0,
        skippedCount: data.skippedCount ?? 0,
        errors: data.errors || [],
      })
    } catch (err: any) {
      setErrorMsg(err?.message || "Import failed")
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <Container className="p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-semibold text-ui-fg-base">Etsy Listings CSV Importer</h1>
            <p className="text-sm text-ui-fg-subtle mt-1">
              Export your Listings CSV from Etsy Shop Manager (Settings → Options → Download Data) and upload it here.
              Material, Technique, Colors, Shape, Pattern, and Sizes are auto-detected for your storefront filters.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 bg-ui-button-inverted text-ui-fg-on-inverted rounded-md text-sm font-medium cursor-pointer hover:opacity-90 shrink-0">
            <ArrowUpTray />
            <span>{isParsing ? "Parsing CSV..." : "Select Etsy CSV"}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>
        </div>

        {fileName && (
          <div className="text-xs text-ui-fg-subtle mb-4">
            Loaded file: <span className="font-mono text-ui-fg-base">{fileName}</span> ({items.length} rugs detected)
          </div>
        )}

        {errorMsg && (
          <div className="p-3 mb-4 rounded-md bg-ui-tag-red-bg text-ui-tag-red-text text-sm">
            {errorMsg}
          </div>
        )}

        {importSummary && (
          <div className="p-4 mb-4 rounded-md border border-ui-border-base bg-ui-bg-subtle text-sm space-y-1">
            <div className="font-semibold text-ui-fg-base">Import Complete</div>
            <div>Imported: <strong>{importSummary.importedCount}</strong></div>
            <div>Skipped (already exists): <strong>{importSummary.skippedCount}</strong></div>
            {importSummary.errors.length > 0 && (
              <div className="text-ui-tag-red-text mt-2">
                Errors ({importSummary.errors.length}): {importSummary.errors.map((e) => `${e.title}: ${e.message}`).join("; ")}
              </div>
            )}
          </div>
        )}

        {items.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-y border-ui-border-base mb-4">
              <div className="flex items-center gap-2">
                <Switch
                  id="publish-toggle"
                  checked={publishOnImport}
                  onCheckedChange={setPublishOnImport}
                />
                <Label htmlFor="publish-toggle" className="text-sm">
                  Publish imported rugs immediately on storefront
                </Label>
              </div>
              <Button
                onClick={handleImport}
                disabled={isImporting}
                variant="primary"
              >
                {isImporting ? "Importing..." : `Import ${items.length} Rugs into Medusa`}
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-ui-border-base text-ui-fg-subtle uppercase">
                    <th className="py-2 pr-3">Image</th>
                    <th className="py-2 pr-3">Title & SKU</th>
                    <th className="py-2 pr-3">Price</th>
                    <th className="py-2 pr-3">Sizes</th>
                    <th className="py-2 pr-3">Material</th>
                    <th className="py-2 pr-3">Technique</th>
                    <th className="py-2 pr-3">Shape</th>
                    <th className="py-2 pr-3">Pattern</th>
                    <th className="py-2 pr-3">Colors</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={item.handle} className="border-b border-ui-border-base align-top">
                      <td className="py-2 pr-3">
                        {item.images[0] ? (
                          <img
                            src={item.images[0]}
                            alt={item.title}
                            className="w-12 h-12 object-cover rounded border border-ui-border-base"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded bg-ui-bg-subtle flex items-center justify-center text-[10px] text-ui-fg-muted">
                            No img
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3 max-w-[220px]">
                        <div className="font-medium text-ui-fg-base line-clamp-2">{item.title}</div>
                        <div className="text-[10px] font-mono text-ui-fg-muted mt-0.5">
                          {item.sku} · {item.images.length} img
                        </div>
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap font-mono">
                        {item.currency.toUpperCase()} {item.price}
                      </td>
                      <td className="py-2 pr-3 max-w-[130px]">
                        <div className="flex flex-wrap gap-1">
                          {item.sizes.map((s) => (
                            <span key={s} className="px-1.5 py-0.5 rounded bg-ui-bg-subtle border border-ui-border-base text-[10px]">
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={item.material}
                          onChange={(e) => updateItemField(idx, { material: e.target.value })}
                          className="border border-ui-border-base rounded px-1.5 py-1 bg-ui-bg-base text-xs"
                        >
                          {MATERIAL_OPTIONS.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={item.technique}
                          onChange={(e) => updateItemField(idx, { technique: e.target.value })}
                          className="border border-ui-border-base rounded px-1.5 py-1 bg-ui-bg-base text-xs"
                        >
                          {TECHNIQUE_OPTIONS.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={item.shape}
                          onChange={(e) => updateItemField(idx, { shape: e.target.value })}
                          className="border border-ui-border-base rounded px-1.5 py-1 bg-ui-bg-base text-xs"
                        >
                          {SHAPE_OPTIONS.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={item.pattern}
                          onChange={(e) => updateItemField(idx, { pattern: e.target.value })}
                          className="border border-ui-border-base rounded px-1.5 py-1 bg-ui-bg-base text-xs"
                        >
                          {PATTERN_OPTIONS.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex flex-wrap gap-1 max-w-[140px]">
                          {item.colors.map((c) => (
                            <span key={c} className="px-1.5 py-0.5 rounded bg-ui-bg-subtle border border-ui-border-base text-[10px]">
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Container>
    </div>
  )
}

