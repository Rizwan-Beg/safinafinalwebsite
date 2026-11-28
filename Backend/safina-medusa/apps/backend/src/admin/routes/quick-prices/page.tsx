import { defineRouteConfig } from "@medusajs/admin-sdk"
import { CurrencyDollar, CheckCircleSolid } from "@medusajs/icons"
import { Container, Heading, Text, Input, Button, Badge, Table } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect, useMemo } from "react"

export const config = defineRouteConfig({
  label: "Quick Prices (INR)",
  icon: CurrencyDollar,
})

export default function QuickPricesAdminPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set())
  const [saved, setSaved] = useState(false)
  const [syncSameSizeDesign, setSyncSameSizeDesign] = useState(true)
  const [bulkSize, setBulkSize] = useState("")
  const [bulkDesign, setBulkDesign] = useState("")
  const [bulkPrice, setBulkPrice] = useState("")
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)
  const [salePercent, setSalePercent] = useState("")
  const [saleTitle, setSaleTitle] = useState("")
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set())

  const { data, isLoading } = useQuery({
    queryKey: ["admin-quick-prices-all"],
    queryFn: async () => (await fetch("/admin/quick-prices")).json(),
  })

  const products = data?.products || []
  const activeSales = data?.activeSales || []

  const { allSizes, allDesigns } = useMemo(() => {
    const sizes = new Set<string>()
    const designs = new Set<string>()
    products.forEach((p: any) => {
      if (p.design) designs.add(p.design)
      ;(p.variants || []).forEach((v: any) => {
        if (v.size) sizes.add(v.size)
      })
    })
    return {
      allSizes: Array.from(sizes).sort(),
      allDesigns: Array.from(designs).sort(),
    }
  }, [products])

  useEffect(() => {
    if (products.length > 0) {
      const map: Record<string, string> = {}
      products.forEach((p: any) => {
        ;(p.variants || []).forEach((v: any) => {
          map[v.id] = String(v.amount ?? 0)
        })
      })
      setPrices(map)
      setDirtyIds(new Set())
    }
  }, [data])

  const saveMutation = useMutation({
    mutationFn: async (updates: Array<{ variant_id: string; amount: number }>) => {
      const res = await fetch("/admin/quick-prices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-quick-prices-all"] })
      setDirtyIds(new Set())
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  const createSaleMutation = useMutation({
    mutationFn: async (payload: { title: string; discountPercent: number; variantIds: string[] }) => {
      const res = await fetch("/admin/quick-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.message || "Failed to create sale")
      return json
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin-quick-prices-all"] })
      setSalePercent("")
      setSaleTitle("")
      setSelectedProductIds(new Set())
      setBulkNotice(`Sale active! ${res.discountedCount} variant(s) discounted.`)
    },
  })

  const deleteSaleMutation = useMutation({
    mutationFn: async (priceListId: string) => {
      const res = await fetch(`/admin/quick-prices?price_list_id=${encodeURIComponent(priceListId)}`, {
        method: "DELETE",
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-quick-prices-all"] })
      setBulkNotice("Sale ended and original prices restored.")
    },
  })

  const filtered = useMemo(() => {
    return products.filter((p: any) => {
      const matchesSearch =
        !search.trim() ||
        p.title?.toLowerCase().includes(search.toLowerCase()) ||
        p.design?.toLowerCase().includes(search.toLowerCase())
      const matchesDesign = !bulkDesign || p.design === bulkDesign
      const matchesSize =
        !bulkSize || (p.variants || []).some((v: any) => v.size === bulkSize)
      return matchesSearch && matchesDesign && matchesSize
    })
  }, [products, search, bulkDesign, bulkSize])

  const matchingBulkVariants = useMemo(() => {
    if (!bulkSize && !bulkDesign) return []
    const matched: Array<{ variant_id: string }> = []
    products.forEach((p: any) => {
      if (bulkDesign && p.design !== bulkDesign) return
      ;(p.variants || []).forEach((v: any) => {
        if (bulkSize && v.size !== bulkSize) return
        matched.push({ variant_id: v.id })
      })
    })
    return matched
  }, [products, bulkSize, bulkDesign])

  const handleVariantPriceChange = (product: any, variant: any, newVal: string) => {
    if (!syncSameSizeDesign) {
      setPrices((prev) => ({ ...prev, [variant.id]: newVal }))
      setDirtyIds((prev) => new Set(prev).add(variant.id))
      return
    }

    const targetSize = variant.size
    const targetDesign = product.design
    const updatedMap: Record<string, string> = {}
    const updatedDirty = new Set(dirtyIds)
    let count = 0

    products.forEach((p: any) => {
      if (p.design !== targetDesign) return
      ;(p.variants || []).forEach((v: any) => {
        if (v.size === targetSize) {
          updatedMap[v.id] = newVal
          updatedDirty.add(v.id)
          count++
        }
      })
    })

    setPrices((prev) => ({ ...prev, ...updatedMap }))
    setDirtyIds(updatedDirty)
    if (count > 1) {
      setBulkNotice(
        `Synced ₹${newVal || 0} across ${count} rugs with Size ${targetSize} & Design ${targetDesign}. Click Save Changes to apply.`
      )
    }
  }

  const handleApplyBulk = (saveImmediately: boolean) => {
    const numericPrice = Number(bulkPrice)
    if (!bulkPrice || Number.isNaN(numericPrice) || numericPrice < 0) return
    if (matchingBulkVariants.length === 0) return

    const updatedMap: Record<string, string> = {}
    const updatedDirty = new Set(dirtyIds)
    const updates: Array<{ variant_id: string; amount: number }> = []

    matchingBulkVariants.forEach(({ variant_id }) => {
      updatedMap[variant_id] = String(Math.round(numericPrice))
      updatedDirty.add(variant_id)
      updates.push({ variant_id, amount: Math.round(numericPrice) })
    })

    setPrices((prev) => ({ ...prev, ...updatedMap }))
    setDirtyIds(updatedDirty)
    setBulkNotice(
      `Updated ${updates.length} variant(s) (${bulkSize || "All Sizes"} · ${bulkDesign || "All Designs"}) to ₹${Math.round(numericPrice)}.`
    )

    if (saveImmediately) {
      saveMutation.mutate(updates)
    }
  }

  const handleSaveAll = () => {
    const updates = Array.from(dirtyIds).map((variant_id) => ({
      variant_id,
      amount: Number(prices[variant_id] || 0),
    }))
    if (updates.length > 0) {
      saveMutation.mutate(updates)
    }
  }

  const saleTargetProducts = useMemo(() => {
    if (selectedProductIds.size > 0) {
      return products.filter((p: any) => selectedProductIds.has(p.id))
    }
    return filtered
  }, [products, filtered, selectedProductIds])

  const saleTargetVariantIds = useMemo(() => {
    const ids: string[] = []
    saleTargetProducts.forEach((p: any) => {
      ;(p.variants || []).forEach((v: any) => ids.push(v.id))
    })
    return ids
  }, [saleTargetProducts])

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p: any) => selectedProductIds.has(p.id))

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedProductIds(new Set())
    } else {
      setSelectedProductIds(new Set(filtered.map((p: any) => p.id)))
    }
  }

  const handleLaunchSale = () => {
    const pct = Number(salePercent)
    if (!pct || Number.isNaN(pct) || pct <= 0 || pct >= 100) return
    if (saleTargetVariantIds.length === 0) return
    createSaleMutation.mutate({
      title: saleTitle.trim() || `${Math.round(pct)}% Off Sale`,
      discountPercent: pct,
      variantIds: saleTargetVariantIds,
    })
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Quick INR Price Manager</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Edit prices for any rug or bulk-update all rugs matching a Size + Design in ₹ INR.
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {saved && (
            <Badge color="green" className="flex items-center gap-1">
              <CheckCircleSolid /> Saved
            </Badge>
          )}
          <Input
            placeholder="Search rugs or design..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-56"
          />
          <Button
            onClick={handleSaveAll}
            isLoading={saveMutation.isPending}
            disabled={dirtyIds.size === 0}
          >
            Save {dirtyIds.size > 0 ? `(${dirtyIds.size}) ` : ""}Changes
          </Button>
        </div>
      </Container>

      <Container className="p-6 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <Heading level="h2">Bulk Update by Size & Design</Heading>
            <Text className="text-ui-fg-subtle text-xs mt-0.5">
              Select a Size and Design (e.g. 6X9 + Persian) to update all matching rugs at once.
            </Text>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncSameSizeDesign}
              onChange={(e) => setSyncSameSizeDesign(e.target.checked)}
              className="rounded border-ui-border-base"
            />
            Auto-sync inline edits to all rugs with same Size & Design
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-ui-fg-subtle">Size</label>
            <select
              value={bulkSize}
              onChange={(e) => setBulkSize(e.target.value)}
              className="h-8 px-2.5 text-sm rounded-md border border-ui-border-base bg-ui-bg-field text-ui-fg-base"
            >
              <option value="">All Sizes</option>
              {allSizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-ui-fg-subtle">Design</label>
            <select
              value={bulkDesign}
              onChange={(e) => setBulkDesign(e.target.value)}
              className="h-8 px-2.5 text-sm rounded-md border border-ui-border-base bg-ui-bg-field text-ui-fg-base"
            >
              <option value="">All Designs</option>
              {allDesigns.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-ui-fg-subtle">New Price (₹ INR)</label>
            <Input
              type="number"
              size="small"
              placeholder="e.g. 145000"
              value={bulkPrice}
              onChange={(e) => setBulkPrice(e.target.value)}
              className="w-36"
            />
          </div>

          <Button
            variant="secondary"
            onClick={() => handleApplyBulk(false)}
            disabled={matchingBulkVariants.length === 0 || !bulkPrice}
          >
            Preview ({matchingBulkVariants.length})
          </Button>

          <Button
            onClick={() => handleApplyBulk(true)}
            isLoading={saveMutation.isPending}
            disabled={matchingBulkVariants.length === 0 || !bulkPrice}
          >
            Apply & Save ({matchingBulkVariants.length})
          </Button>

          {(bulkSize || bulkDesign) && (
            <Button
              variant="transparent"
              onClick={() => {
                setBulkSize("")
                setBulkDesign("")
                setBulkNotice(null)
              }}
            >
              Clear Filter
            </Button>
          )}
        </div>

        {bulkNotice && (
          <Text className="text-xs text-ui-fg-interactive">{bulkNotice}</Text>
        )}
      </Container>

      <Container className="p-6 flex flex-col gap-4">
        <div>
          <Heading level="h2">Percentage Sale (% Off)</Heading>
          <Text className="text-ui-fg-subtle text-xs mt-0.5">
            Enter a percentage like 20 or 60 to automatically discount{" "}
            {selectedProductIds.size > 0
              ? `the ${selectedProductIds.size} selected rug(s)`
              : `all ${filtered.length} filtered rug(s)`}{" "}
            — the storefront will automatically show the strikethrough original price + discounted price.
          </Text>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-ui-fg-subtle">Discount %</label>
            <Input
              type="number"
              size="small"
              placeholder="e.g. 60"
              value={salePercent}
              onChange={(e) => setSalePercent(e.target.value)}
              className="w-28"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-ui-fg-subtle">Sale Name (optional)</label>
            <Input
              size="small"
              placeholder="e.g. Festive 60% Off"
              value={saleTitle}
              onChange={(e) => setSaleTitle(e.target.value)}
              className="w-52"
            />
          </div>

          <Button
            onClick={handleLaunchSale}
            isLoading={createSaleMutation.isPending}
            disabled={!salePercent || Number(salePercent) <= 0 || Number(salePercent) >= 100 || saleTargetVariantIds.length === 0}
          >
            Launch {salePercent ? `${salePercent}% Off ` : ""}Sale ({saleTargetProducts.length} rugs)
          </Button>

          {selectedProductIds.size > 0 && (
            <Button variant="transparent" onClick={() => setSelectedProductIds(new Set())}>
              Clear Selection ({selectedProductIds.size})
            </Button>
          )}
        </div>

        {activeSales.length > 0 && (
          <div className="pt-3 border-t border-ui-border-base flex flex-col gap-2">
            <Text className="text-xs font-medium text-ui-fg-subtle">Active / Created Sales</Text>
            <div className="flex flex-wrap gap-2">
              {activeSales.map((s: any) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-ui-border-base bg-ui-bg-subtle/40 text-xs"
                >
                  <Badge color={s.status === "active" ? "green" : "grey"}>{s.status}</Badge>
                  <span className="font-medium">{s.title}</span>
                  <button
                    type="button"
                    onClick={() => deleteSaleMutation.mutate(s.id)}
                    className="text-ui-fg-error hover:underline ml-1"
                  >
                    End Sale
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Container>

      <Container className="p-6">
        {isLoading ? (
          <Text>Loading product prices...</Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell className="w-10">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    title="Select all visible rugs"
                  />
                </Table.HeaderCell>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>Design</Table.HeaderCell>
                <Table.HeaderCell>Variants & ₹ INR Prices</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {filtered.map((p: any) => (
                <Table.Row key={p.id}>
                  <Table.Cell className="align-top py-4">
                    <input
                      type="checkbox"
                      checked={selectedProductIds.has(p.id)}
                      onChange={(e) => {
                        setSelectedProductIds((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(p.id)
                          else next.delete(p.id)
                          return next
                        })
                      }}
                    />
                  </Table.Cell>
                  <Table.Cell className="align-top py-4">
                    <div className="flex items-center gap-3">
                      {p.thumbnail && (
                        <img
                          src={p.thumbnail}
                          alt={p.title}
                          className="w-10 h-10 object-cover rounded border border-ui-border-base"
                        />
                      )}
                      <div>
                        <div className="font-medium text-sm">{p.title}</div>
                        <div className="text-xs text-ui-fg-subtle">{p.variants?.length || 0} size(s)</div>
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell className="align-top py-4">
                    <Badge color="grey">{p.design || "Other"}</Badge>
                  </Table.Cell>
                  <Table.Cell className="py-4">
                    <div className="flex flex-wrap gap-3">
                      {(p.variants || []).map((v: any) => (
                        <div
                          key={v.id}
                          className="flex items-center gap-2 px-3 py-1.5 rounded border border-ui-border-base bg-ui-bg-subtle/30"
                        >
                          <span className="text-xs font-medium">{v.size || v.title}</span>
                          <span className="text-xs text-ui-fg-subtle">₹</span>
                          <Input
                            type="number"
                            size="small"
                            className="w-24"
                            value={prices[v.id] ?? ""}
                            onChange={(e) => handleVariantPriceChange(p, v, e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>
    </div>
  )
}

