import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ArrowUpTray } from "@medusajs/icons"
import { Container, Button, Switch, Label } from "@medusajs/ui"
import { useEffect, useMemo, useState } from "react"
import type { ParsedEtsyRug } from "../../../utils/etsy-csv-parser"

export const config = defineRouteConfig({
  label: "Etsy Importer",
  icon: ArrowUpTray,
})

interface EtsyImportJobState {
  jobId: string
  status: "running" | "completed" | "failed"
  fileName: string
  totalInCsv: number
  totalToProcess: number
  processed: number
  importedCount: number
  skippedCount: number
  currentTitle: string
  errors: Array<{ title: string; message: string }>
  createdProducts: Array<{ id: string; title: string; handle: string }>
  startedAt: number
  finishedAt: number | null
  errorMessage?: string
}

const MATERIAL_OPTIONS = ["Wool", "Silk", "Cotton", "Jute", "Synthetic", "Blend"]
const TECHNIQUE_OPTIONS = ["Hand-Knotted", "Hand-Tufted", "Flatweave", "Handloom", "Machine-Made"]
const SHAPE_OPTIONS = ["Rectangle", "Round", "Runner", "Square", "Oval"]
const PATTERN_OPTIONS = ["Traditional", "Tribal", "Geometric", "Floral", "Solid", "Modern"]

const PAGE_SIZE = 50

export default function EtsyImporterPage() {
  const [fileName, setFileName] = useState<string>("")
  const [items, setItems] = useState<ParsedEtsyRug[]>([])
  const [alreadyListedCount, setAlreadyListedCount] = useState<number>(0)
  const [showOnlyNew, setShowOnlyNew] = useState<boolean>(true)
  const [page, setPage] = useState<number>(1)
  const [publishOnImport, setPublishOnImport] = useState<boolean>(true)
  const [isParsing, setIsParsing] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string>("")
  const [activeJob, setActiveJob] = useState<EtsyImportJobState | null>(null)

  const newItems = useMemo(() => items.filter((it) => !it.alreadyExists), [items])
  const visibleItems = useMemo(
    () => (showOnlyNew ? newItems : items),
    [showOnlyNew, newItems, items]
  )
  const totalPages = Math.max(1, Math.ceil(visibleItems.length / PAGE_SIZE))
  const pagedItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return visibleItems.slice(start, start + PAGE_SIZE)
  }, [visibleItems, page])

  const fetchJobStatus = async () => {
    try {
      const res = await fetch("/admin/etsy-import")
      if (!res.ok) return null
      const data = await res.json()
      const job = (data?.job || null) as EtsyImportJobState | null
      setActiveJob(job)

      if (job?.status === "completed" && job.createdProducts?.length) {
        const createdHandles = new Set(job.createdProducts.map((p) => p.handle))
        setItems((prev) =>
          prev.map((it) =>
            createdHandles.has(it.handle)
              ? { ...it, alreadyExists: true, matchReason: "imported" }
              : it
          )
        )
      }
      return job
    } catch {
      return null
    }
  }

  // Hydrate running/completed background job immediately when returning to this tab
  useEffect(() => {
    fetchJobStatus()
  }, [])

  // Poll every 1.5s while a background import is running
  useEffect(() => {
    if (activeJob?.status !== "running") return
    const timer = setInterval(() => {
      fetchJobStatus()
    }, 1500)
    return () => clearInterval(timer)
  }, [activeJob?.status])

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setFileName(file.name)
    setErrorMsg("")
    setPage(1)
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
      setAlreadyListedCount(Number(data.alreadyListedCount || 0))
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not parse CSV file")
      setItems([])
      setAlreadyListedCount(0)
    } finally {
      setIsParsing(false)
      e.target.value = ""
    }
  }

  const updateItemField = (handle: string, patch: Partial<ParsedEtsyRug>) => {
    setItems((prev) =>
      prev.map((item) => (item.handle === handle ? { ...item, ...patch } : item))
    )
  }

  const handleImport = async () => {
    const targets = newItems.length > 0 ? newItems : items
    if (targets.length === 0) return

    setErrorMsg("")
    try {
      const res = await fetch("/admin/etsy-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "import",
          items: targets,
          publish: publishOnImport,
          fileName: fileName || "Etsy CSV",
          totalInCsv: items.length,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data?.job) setActiveJob(data.job)
        throw new Error(data?.message || "Failed to start Etsy import")
      }
      if (data?.job) {
        setActiveJob(data.job)
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not start import")
    }
  }

  const handleDismissJob = async () => {
    try {
      await fetch("/admin/etsy-import", { method: "DELETE" })
    } catch {
      // ignore
    }
    setActiveJob(null)
  }

  const isImporting = activeJob?.status === "running"
  const pct =
    activeJob && activeJob.totalToProcess > 0
      ? Math.min(100, Math.round((activeJob.processed / activeJob.totalToProcess) * 100))
      : 0

  return (
    <div className="flex flex-col gap-6 p-6">
      <Container className="p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-semibold text-ui-fg-base">Etsy Listings CSV Importer</h1>
            <p className="text-sm text-ui-fg-subtle mt-1">
              Export your Listings CSV from Etsy Shop Manager (Settings → Options → Download Data) and upload it here.
              Imports run in the background on the server, so switching tabs won&apos;t interrupt or hide progress.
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
          <div className="text-xs text-ui-fg-subtle mb-4 flex flex-wrap items-center gap-3">
            <span>
              Loaded file: <span className="font-mono text-ui-fg-base">{fileName}</span>
            </span>
            <span>· Total in CSV: <strong>{items.length}</strong></span>
            <span>· Already listed: <strong>{alreadyListedCount}</strong></span>
            <span>· New to import: <strong>{newItems.length}</strong></span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 mb-4 rounded-md bg-ui-tag-red-bg text-ui-tag-red-text text-sm">
            {errorMsg}
          </div>
        )}

        {activeJob && activeJob.status === "running" && (
          <div className="p-4 mb-4 rounded-md border border-ui-border-base bg-ui-bg-subtle text-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ui-fg-base">
                Listing Rugs in Background ({activeJob.fileName})
              </span>
              <span className="font-mono text-xs">
                {activeJob.processed} / {activeJob.totalToProcess} ({pct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded bg-ui-bg-base overflow-hidden border border-ui-border-base">
              <div
                className="h-full bg-ui-button-inverted transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ui-fg-subtle">
              <span className="truncate max-w-md">
                {activeJob.currentTitle ? `Current: ${activeJob.currentTitle}` : "Processing..."}
              </span>
              <span>
                Imported: <strong>{activeJob.importedCount}</strong> · Skipped: <strong>{activeJob.skippedCount}</strong> · Errors: <strong>{activeJob.errors.length}</strong>
              </span>
            </div>
          </div>
        )}

        {activeJob && (activeJob.status === "completed" || activeJob.status === "failed") && (
          <div className="p-4 mb-4 rounded-md border border-ui-border-base bg-ui-bg-subtle text-sm space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-ui-fg-base">
                {activeJob.status === "completed" ? "Import Complete" : "Import Failed"} ({activeJob.fileName})
              </div>
              <Button size="small" variant="secondary" onClick={handleDismissJob}>
                Dismiss
              </Button>
            </div>
            <div>Imported: <strong>{activeJob.importedCount}</strong></div>
            <div>Skipped (already listed): <strong>{activeJob.skippedCount}</strong></div>
            {activeJob.errorMessage && (
              <div className="text-ui-tag-red-text">{activeJob.errorMessage}</div>
            )}
            {activeJob.errors.length > 0 && (
              <div className="text-ui-tag-red-text mt-2 max-h-40 overflow-y-auto text-xs">
                Errors ({activeJob.errors.length}):{" "}
                {activeJob.errors.map((e) => `${e.title}: ${e.message}`).join("; ")}
              </div>
            )}
          </div>
        )}

        {items.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-y border-ui-border-base mb-4">
              <div className="flex flex-wrap items-center gap-6">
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
                <div className="flex items-center gap-2">
                  <Switch
                    id="only-new-toggle"
                    checked={showOnlyNew}
                    onCheckedChange={(val) => {
                      setShowOnlyNew(val)
                      setPage(1)
                    }}
                  />
                  <Label htmlFor="only-new-toggle" className="text-sm">
                    Show only remaining new rugs ({newItems.length})
                  </Label>
                </div>
              </div>
              <Button
                onClick={handleImport}
                disabled={isImporting || newItems.length === 0}
                variant="primary"
              >
                {isImporting
                  ? `Importing ${activeJob?.processed || 0}/${activeJob?.totalToProcess || newItems.length}...`
                  : newItems.length === 0
                  ? "All CSV Rugs Already Listed"
                  : `Import ${newItems.length} Remaining Rugs`}
              </Button>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-ui-fg-subtle mb-3">
                <span>
                  Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, visibleItems.length)} of {visibleItems.length}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="font-mono">Page {page} / {totalPages}</span>
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-ui-border-base text-ui-fg-subtle uppercase">
                    <th className="py-2 pr-3">Image</th>
                    <th className="py-2 pr-3">Title & SKU</th>
                    <th className="py-2 pr-3">Status</th>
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
                  {pagedItems.map((item) => (
                    <tr key={item.handle} className="border-b border-ui-border-base align-top">
                      <td className="py-2 pr-3">
                        {item.images[0] ? (
                          <img
                            src={item.images[0]}
                            alt={item.title}
                            loading="lazy"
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
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {item.alreadyExists ? (
                          <span className="px-2 py-0.5 rounded bg-ui-bg-subtle border border-ui-border-base text-[10px] text-ui-fg-muted">
                            Already listed
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-ui-tag-green-bg text-ui-tag-green-text text-[10px]">
                            New
                          </span>
                        )}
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
                          onChange={(e) => updateItemField(item.handle, { material: e.target.value })}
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
                          onChange={(e) => updateItemField(item.handle, { technique: e.target.value })}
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
                          onChange={(e) => updateItemField(item.handle, { shape: e.target.value })}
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
                          onChange={(e) => updateItemField(item.handle, { pattern: e.target.value })}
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
