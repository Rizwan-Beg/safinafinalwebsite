import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, AdminProduct } from "@medusajs/framework/types"
import { Container, Heading, Text, Input, Button, Badge } from "@medusajs/ui"
import { CheckCircleSolid, CurrencyDollar } from "@medusajs/icons"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect } from "react"

const QuickPriceEditorWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient()
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["admin-quick-prices", product.id],
    queryFn: async () => {
      const res = await fetch(`/admin/quick-prices?product_id=${product.id}`)
      return res.json()
    },
  })

  const variants = data?.product?.variants || []

  useEffect(() => {
    if (variants.length > 0) {
      const map: Record<string, string> = {}
      variants.forEach((v: any) => {
        map[v.id] = String(v.amount ?? 0)
      })
      setPrices(map)
    }
  }, [data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const updates = variants.map((v: any) => ({
        variant_id: v.id,
        amount: Number(prices[v.id] || 0),
      }))
      const res = await fetch("/admin/quick-prices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-quick-prices", product.id] })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2">
          <CurrencyDollar className="text-ui-fg-subtle" />
          <div>
            <Heading level="h2">Quick INR Pricing</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Edit variant prices directly in ₹ INR without opening sub-menus.
            </Text>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {saved && (
            <Badge color="green" className="flex items-center gap-1">
              <CheckCircleSolid /> Saved
            </Badge>
          )}
          <Button
            size="small"
            onClick={() => saveMutation.mutate()}
            isLoading={saveMutation.isPending}
            disabled={isLoading || variants.length === 0}
          >
            Save INR Prices
          </Button>
        </div>
      </div>

      <div className="px-6 py-4">
        {isLoading ? (
          <Text size="small" className="text-ui-fg-subtle">Loading variant prices...</Text>
        ) : variants.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">No variants found for this product.</Text>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {variants.map((v: any) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 p-3 rounded-lg border border-ui-border-base bg-ui-bg-subtle/40"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{v.title}</div>
                  <div className="text-[11px] text-ui-fg-muted truncate">
                    {v.sku || "No SKU"}
                    {v.isFallback && v.sourceCurrency !== "inr" ? ` (was ${v.sourceCurrency.toUpperCase()})` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 w-32 shrink-0">
                  <span className="text-sm font-medium text-ui-fg-subtle">₹</span>
                  <Input
                    type="number"
                    size="small"
                    value={prices[v.id] ?? ""}
                    onChange={(e) => setPrices((prev) => ({ ...prev, [v.id]: e.target.value }))}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.before",
})

export default QuickPriceEditorWidget

