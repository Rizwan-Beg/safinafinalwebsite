import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { PriceListStatus } from "@medusajs/framework/utils"
import {
  createPriceListsWorkflow,
  deletePriceListsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"

function extractInrOrFallbackPrice(variant: any): { amount: number; currency: string; isFallback: boolean } {
  const prices = variant?.price_set?.prices || variant?.prices || []
  const inr = prices.find((p: any) => p.currency_code?.toLowerCase() === "inr")
  if (inr) {
    return { amount: Number(inr.amount) || 0, currency: "inr", isFallback: false }
  }
  const first = prices[0]
  if (first) {
    return { amount: Number(first.amount) || 0, currency: first.currency_code || "inr", isFallback: true }
  }
  return { amount: 0, currency: "inr", isFallback: true }
}

function inferDesign(product: any): string {
  const metaPattern = product?.metadata?.pattern || product?.metadata?.design
  if (typeof metaPattern === "string" && metaPattern.trim() && metaPattern.trim().toLowerCase() !== "unknown") {
    return metaPattern.trim()
  }
  const text = `${product?.title || ""} ${product?.metadata?.etsy_tags || ""}`.toLowerCase()
  const known = [
    ["persian", "Persian"],
    ["mughal", "Mughal"],
    ["floral", "Floral"],
    ["medallion", "Medallion"],
    ["geometric", "Geometric"],
    ["abstract", "Abstract"],
    ["traditional", "Traditional"],
    ["tribal", "Tribal"],
    ["kilim", "Kilim"],
    ["modern", "Modern"],
    ["solid", "Solid"],
    ["oushak", "Oushak"],
    ["heriz", "Heriz"],
    ["kazak", "Kazak"],
    ["bokhara", "Bokhara"],
    ["hamadan", "Hamadan"],
  ]
  for (const [needle, label] of known) {
    if (text.includes(needle)) return label
  }
  return "Other"
}

function normalizeSizeLabel(variantTitle: string, collectionTitle?: string): string {
  const raw = (variantTitle || "").trim()
  if (raw && !["default", "default title", "standard", "one size"].includes(raw.toLowerCase())) {
    return raw.toUpperCase().replace(/\s+/g, "")
  }
  if (collectionTitle) {
    return collectionTitle.trim().toUpperCase().replace(/\s+/g, "")
  }
  return "STANDARD"
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { product_id } = req.query as { product_id?: string }
  const query = req.scope.resolve("query") as any

  if (product_id) {
    const { data: products } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "title",
        "thumbnail",
        "metadata",
        "collection.id",
        "collection.title",
        "variants.id",
        "variants.title",
        "variants.sku",
        "variants.price_set.prices.*",
      ],
      filters: { id: product_id },
    })
    const product = products?.[0]
    if (!product) {
      return res.status(404).json({ message: "Product not found" })
    }
    const design = inferDesign(product)
    const variants = (product.variants || []).map((v: any) => {
      const resolved = extractInrOrFallbackPrice(v)
      return {
        id: v.id,
        title: v.title,
        size: normalizeSizeLabel(v.title, product.collection?.title),
        sku: v.sku,
        amount: resolved.amount,
        sourceCurrency: resolved.currency,
        isFallback: resolved.isFallback,
      }
    })
    return res.json({ product: { id: product.id, title: product.title, design, variants } })
  }

  // Bulk list for Quick Price Manager page
  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "thumbnail",
      "status",
      "metadata",
      "collection.id",
      "collection.title",
      "variants.id",
      "variants.title",
      "variants.sku",
      "variants.price_set.prices.*",
    ],
  })

  const formatted = (products || []).map((p: any) => ({
    id: p.id,
    title: p.title,
    thumbnail: p.thumbnail,
    status: p.status,
    design: inferDesign(p),
    collectionTitle: p.collection?.title || "",
    variants: (p.variants || []).map((v: any) => {
      const resolved = extractInrOrFallbackPrice(v)
      return {
        id: v.id,
        title: v.title,
        size: normalizeSizeLabel(v.title, p.collection?.title),
        sku: v.sku,
        amount: resolved.amount,
        sourceCurrency: resolved.currency,
        isFallback: resolved.isFallback,
      }
    }),
  }))

  let activeSales: any[] = []
  try {
    const { data: priceLists } = await query.graph({
      entity: "price_list",
      fields: ["id", "title", "description", "type", "status", "created_at"],
    })
    activeSales = (priceLists || [])
      .filter((pl: any) => pl.type === "sale" || pl.description?.includes("Quick INR Price"))
      .sort(
        (a: any, b: any) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      )
  } catch {
    activeSales = []
  }

  return res.json({ products: formatted, activeSales })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = (req.body || {}) as {
    title?: string
    discountPercent?: number
    variantIds?: string[]
  }

  const discountPercent = Number(body.discountPercent)
  if (!discountPercent || Number.isNaN(discountPercent) || discountPercent <= 0 || discountPercent >= 100) {
    return res.status(400).json({ message: "discountPercent must be between 1 and 99" })
  }

  const variantIds = Array.isArray(body.variantIds) ? body.variantIds.filter(Boolean) : []
  if (variantIds.length === 0) {
    return res.status(400).json({ message: "variantIds array is required" })
  }

  const query = req.scope.resolve("query") as any
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "price_set.prices.*"],
    filters: { id: variantIds },
  })

  const pricesPayload: Array<{ amount: number; currency_code: string; variant_id: string }> = []
  for (const v of variants || []) {
    const resolved = extractInrOrFallbackPrice(v)
    if (resolved.amount > 0) {
      const discounted = Math.max(1, Math.round(resolved.amount * (1 - discountPercent / 100)))
      pricesPayload.push({
        amount: discounted,
        currency_code: "inr",
        variant_id: v.id,
      })
    }
  }

  if (pricesPayload.length === 0) {
    return res.status(400).json({ message: "No variants with valid INR prices found" })
  }

  const saleTitle = (body.title || "").trim() || `${Math.round(discountPercent)}% Off Sale`
  const { result } = await createPriceListsWorkflow(req.scope).run({
    input: {
      price_lists_data: [
        {
          title: saleTitle,
          description: `${Math.round(discountPercent)}% off created from Quick INR Price`,
          status: PriceListStatus.ACTIVE,
          prices: pricesPayload,
        },
      ],
    },
  })

  return res.json({
    success: true,
    priceList: result?.[0] || null,
    discountedCount: pricesPayload.length,
  })
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const { price_list_id } = req.query as { price_list_id?: string }
  if (!price_list_id) {
    return res.status(400).json({ message: "price_list_id is required" })
  }
  await deletePriceListsWorkflow(req.scope).run({
    input: { ids: [price_list_id] },
  })
  return res.json({ success: true })
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = (req.body || {}) as {
    updates?: Array<{ variant_id: string; amount: number }>
  }

  if (!Array.isArray(body.updates) || body.updates.length === 0) {
    return res.status(400).json({ message: "updates array is required" })
  }

  const validUpdates = body.updates.filter((u) => Boolean(u?.variant_id))
  const CHUNK_SIZE = 5
  for (let i = 0; i < validUpdates.length; i += CHUNK_SIZE) {
    const chunk = validUpdates.slice(i, i + CHUNK_SIZE)
    await Promise.all(
      chunk.map((item) => {
        const cleanAmount = Math.max(0, Math.round(Number(item.amount) || 0))
        return updateProductVariantsWorkflow(req.scope).run({
          input: {
            selector: { id: item.variant_id },
            update: {
              prices: [
                {
                  currency_code: "inr",
                  amount: cleanAmount,
                },
              ],
            },
          },
        })
      })
    )
  }

  return res.json({ success: true, updatedCount: validUpdates.length })
}

