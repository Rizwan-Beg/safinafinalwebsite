import crypto from "crypto"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createCollectionsWorkflow,
  createInventoryItemsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { parseEtsyListingsCsv, generateSafinaSku, type ParsedEtsyRug } from "../../../utils/etsy-csv-parser"

interface EtsyImportBody {
  mode: "preview" | "import"
  csvText?: string
  items?: ParsedEtsyRug[]
  publish?: boolean
  fileName?: string
  totalInCsv?: number
}

export interface EtsyImportJobState {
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

const g = globalThis as unknown as { __safinaEtsyImportJob?: EtsyImportJobState | null }

function getActiveJob(): EtsyImportJobState | null {
  return g.__safinaEtsyImportJob ?? null
}

function setActiveJob(job: EtsyImportJobState | null) {
  g.__safinaEtsyImportJob = job
}

function normalizeTitleKey(title: unknown): string {
  return String(title || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

async function loadExistingCatalogLookup(scope: any) {
  const productModule = scope.resolve(Modules.PRODUCT) as any
  const inventoryModule = scope.resolve(Modules.INVENTORY) as any

  const [existingProducts, existingInventoryItems] = await Promise.all([
    productModule.listProducts({}, { take: 5000, relations: ["variants"] }).catch(() => []),
    inventoryModule.listInventoryItems({}, { take: 10000 }).catch(() => []),
  ])

  const existingHandles = new Set<string>()
  const existingTitles = new Set<string>()
  const existingSkus = new Set<string>()
  const existingEtsySkus = new Set<string>()

  for (const p of existingProducts || []) {
    if (p?.handle) existingHandles.add(String(p.handle).toLowerCase())
    if (p?.title) existingTitles.add(normalizeTitleKey(p.title))
    if (p?.metadata?.etsy_sku) existingEtsySkus.add(String(p.metadata.etsy_sku).toLowerCase())
    for (const v of p?.variants || []) {
      if (v?.sku) existingSkus.add(String(v.sku).toLowerCase())
    }
  }

  for (const inv of existingInventoryItems || []) {
    if (inv?.sku) existingSkus.add(String(inv.sku).toLowerCase())
  }

  return { existingHandles, existingTitles, existingSkus, existingEtsySkus }
}

function allocateUniqueSku(baseSku: string, existingSkus: Set<string>): string {
  const candidate = String(baseSku || "SAFINA-RUG").trim()
  if (!existingSkus.has(candidate.toLowerCase())) {
    existingSkus.add(candidate.toLowerCase())
    return candidate
  }
  let suffix = 2
  while (existingSkus.has(`${candidate}-${suffix}`.toLowerCase())) {
    suffix++
  }
  const unique = `${candidate}-${suffix}`
  existingSkus.add(unique.toLowerCase())
  return unique
}

function buildProductInput(
  item: ParsedEtsyRug,
  opts: {
    status: ProductStatus
    defaultShippingProfileId: string
    defaultSalesChannelId?: string
    categoryMap: Map<string, string>
    collectionMap: Map<string, string>
    existingSkus: Set<string>
  }
) {
  const sizes = item.sizes.length > 0 ? item.sizes : ["Standard"]
  const categoryIds = [
    opts.categoryMap.get(item.technique?.toLowerCase() || ""),
    opts.categoryMap.get(item.material?.toLowerCase() || ""),
  ].filter((id): id is string => Boolean(id))

  const primarySize = (sizes[0] || "Standard").trim()
  const collectionId = opts.collectionMap.get(primarySize.toLowerCase())

  return {
    title: item.title,
    handle: item.handle,
    description: item.description || item.title,
    status: opts.status,
    shipping_profile_id: opts.defaultShippingProfileId,
    ...(collectionId ? { collection_id: collectionId } : {}),
    ...(opts.defaultSalesChannelId
      ? { sales_channels: [{ id: opts.defaultSalesChannelId }] }
      : {}),
    ...(categoryIds.length > 0 ? { category_ids: Array.from(new Set(categoryIds)) } : {}),
    ...(item.images[0] ? { thumbnail: item.images[0] } : {}),
    images: item.images.map((url) => ({ url })),
    options: [
      {
        title: "Size",
        values: sizes,
      },
    ],
    variants: sizes.map((size, sIdx) => {
      const baseSku =
        sizes.length > 1
          ? `${generateSafinaSku(
              item.technique,
              size,
              item.pattern,
              100 + item.rowIndex,
              `${item.title} ${item.description}`
            )}V${sIdx + 1}`
          : item.sku
      const uniqueSku = allocateUniqueSku(baseSku, opts.existingSkus)
      return {
        title: size,
        sku: uniqueSku,
        manage_inventory: true,
        options: {
          Size: size,
        },
        prices: [
          {
            amount: Math.max(0, Math.round(item.price)),
            currency_code: item.currency || "inr",
          },
        ],
      }
    }),
    metadata: {
      source: "etsy_csv",
      etsy_sku: item.sku,
      etsy_tags: item.tags,
      material: item.material,
      technique: item.technique,
      shape: item.shape,
      pattern: item.pattern,
      colors: item.colors,
      rooms: item.rooms,
    },
  }
}

async function seedBatchInventory(
  scope: any,
  query: any,
  defaultLocId: string | undefined,
  createdProductsList: any[],
  sourceItems: ParsedEtsyRug[]
) {
  if (!defaultLocId || !createdProductsList.length) return
  try {
    const link = scope.resolve(ContainerRegistrationKeys.LINK) as any
    const inventoryModule = scope.resolve(Modules.INVENTORY) as any

    for (let pIdx = 0; pIdx < createdProductsList.length; pIdx++) {
      const createdProd = createdProductsList[pIdx]
      const srcItem = sourceItems[pIdx]
      const qty = Math.max(1, Number(srcItem?.quantity) || 1)
      for (const v of createdProd.variants || []) {
        try {
          const sku = v.sku || v.id
          const { data: variantData } = await query.graph({
            entity: "product_variant",
            fields: ["id", "inventory_items.inventory_item_id"],
            filters: { id: v.id },
          })
          let invItemId: string | undefined =
            variantData?.[0]?.inventory_items?.[0]?.inventory_item_id

          if (!invItemId) {
            const existingItems = await inventoryModule.listInventoryItems({ sku })
            if (existingItems?.length > 0) {
              invItemId = existingItems[0].id
            } else {
              const { result: invItems } = await createInventoryItemsWorkflow(scope).run({
                input: {
                  items: [{ sku, title: v.title || createdProd.title, requires_shipping: true }],
                },
              })
              invItemId = invItems?.[0]?.id
            }
            if (invItemId) {
              await link.create({
                [Modules.PRODUCT]: { variant_id: v.id },
                [Modules.INVENTORY]: { inventory_item_id: invItemId },
              })
            }
          }

          if (invItemId) {
            const existingLevels = await inventoryModule.listInventoryLevels({
              inventory_item_id: invItemId,
              location_id: defaultLocId,
            })
            if (!existingLevels || existingLevels.length === 0) {
              await inventoryModule.createInventoryLevels([
                {
                  inventory_item_id: invItemId,
                  location_id: defaultLocId,
                  stocked_quantity: qty,
                },
              ])
            } else if (Number(existingLevels[0].stocked_quantity || 0) === 0) {
              await inventoryModule.updateInventoryLevels([
                {
                  inventory_item_id: invItemId,
                  location_id: defaultLocId,
                  stocked_quantity: qty,
                },
              ])
            }
          }
        } catch (vInvErr) {
          console.warn(`Etsy import inventory seeding warning for variant ${v.sku || v.id}:`, vInvErr)
        }
      }
    }
  } catch (invErr) {
    console.warn("Etsy import inventory seeding warning:", invErr)
  }
}

async function runBackgroundImportJob(
  job: EtsyImportJobState,
  scope: any,
  items: ParsedEtsyRug[],
  publish: boolean
) {
  try {
    const query = scope.resolve(ContainerRegistrationKeys.QUERY)

    const [{ data: shippingProfiles }, { data: salesChannels }, { data: stockLocations }] =
      await Promise.all([
        query.graph({ entity: "shipping_profile", fields: ["id", "name"] }),
        query.graph({ entity: "sales_channel", fields: ["id", "name"] }),
        query.graph({ entity: "stock_location", fields: ["id"] }),
      ])

    const defaultShippingProfileId = shippingProfiles?.[0]?.id
    if (!defaultShippingProfileId) {
      job.status = "failed"
      job.errorMessage = "No shipping profile found in Medusa. Please create a default shipping profile first."
      job.finishedAt = Date.now()
      return
    }
    const defaultSalesChannelId = salesChannels?.[0]?.id
    const defaultLocId = stockLocations?.[0]?.id

    const { existingHandles, existingTitles, existingSkus, existingEtsySkus } =
      await loadExistingCatalogLookup(scope)

    const { data: existingCategories } = await query.graph({
      entity: "product_category",
      fields: ["id", "name", "handle"],
    })
    const categoryMap = new Map<string, string>()
    for (const cat of existingCategories || []) {
      if (cat.name) categoryMap.set(cat.name.toLowerCase(), cat.id)
    }

    const neededCategoryNames = new Set<string>()
    for (const item of items) {
      if (item.technique) neededCategoryNames.add(item.technique)
      if (item.material) neededCategoryNames.add(item.material)
    }

    const missingCategories = Array.from(neededCategoryNames).filter(
      (name) => !categoryMap.has(name.toLowerCase())
    )
    if (missingCategories.length > 0) {
      try {
        const { result: createdCats } = await createProductCategoriesWorkflow(scope).run({
          input: {
            product_categories: missingCategories.map((name) => ({
              name,
              is_active: true,
            })),
          },
        })
        for (const cat of createdCats || []) {
          categoryMap.set(cat.name.toLowerCase(), cat.id)
        }
      } catch (err) {
        console.warn("Could not auto-create some categories:", err)
      }
    }

    const { data: existingCollections } = await query.graph({
      entity: "product_collection",
      fields: ["id", "title", "handle"],
    })
    const collectionMap = new Map<string, string>()
    for (const col of existingCollections || []) {
      if (col.title) collectionMap.set(col.title.toLowerCase(), col.id)
    }

    const neededSizeCollections = new Set<string>()
    for (const item of items) {
      const primarySize = (item.sizes?.[0] || "Standard").trim()
      if (primarySize) neededSizeCollections.add(primarySize)
    }

    const missingCollections = Array.from(neededSizeCollections).filter(
      (title) => !collectionMap.has(title.toLowerCase())
    )
    if (missingCollections.length > 0) {
      try {
        const { result: createdCols } = await createCollectionsWorkflow(scope).run({
          input: {
            collections: missingCollections.map((title) => ({ title })),
          },
        })
        for (const col of createdCols || []) {
          collectionMap.set(col.title.toLowerCase(), col.id)
        }
      } catch (err) {
        console.warn("Could not auto-create some size collections:", err)
      }
    }

    const toCreate: ParsedEtsyRug[] = []
    for (const item of items) {
      const handleKey = String(item.handle || "").toLowerCase()
      const titleKey = normalizeTitleKey(item.title)
      const etsySkuKey = String(item.sku || "").toLowerCase()

      if (
        (handleKey && existingHandles.has(handleKey)) ||
        (titleKey && existingTitles.has(titleKey)) ||
        (etsySkuKey && existingEtsySkus.has(etsySkuKey))
      ) {
        job.skippedCount++
        job.processed++
        continue
      }
      if (handleKey) existingHandles.add(handleKey)
      if (titleKey) existingTitles.add(titleKey)
      if (etsySkuKey) existingEtsySkus.add(etsySkuKey)
      toCreate.push(item)
    }

    const status = publish ? ProductStatus.PUBLISHED : ProductStatus.DRAFT
    const BATCH_SIZE = 10

    for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
      const batch = toCreate.slice(i, i + BATCH_SIZE)
      job.currentTitle = batch[0]?.title || "Importing batch..."

      const productInputs = batch.map((item) =>
        buildProductInput(item, {
          status,
          defaultShippingProfileId,
          defaultSalesChannelId,
          categoryMap,
          collectionMap,
          existingSkus,
        })
      )

      try {
        const { result } = await createProductsWorkflow(scope).run({
          input: { products: productInputs },
        })
        await seedBatchInventory(scope, query, defaultLocId, result || [], batch)
        for (const p of result || []) {
          job.createdProducts.push({ id: p.id, title: p.title, handle: p.handle })
          job.importedCount++
        }
        job.processed += batch.length
      } catch {
        // Fallback to single-item import so 1 bad rug never fails the other 9 in the batch
        for (let idx = 0; idx < batch.length; idx++) {
          const singleItem = batch[idx]
          const singleInput = productInputs[idx]
          job.currentTitle = singleItem.title
          try {
            const { result: singleRes } = await createProductsWorkflow(scope).run({
              input: { products: [singleInput] },
            })
            await seedBatchInventory(scope, query, defaultLocId, singleRes || [], [singleItem])
            for (const p of singleRes || []) {
              job.createdProducts.push({ id: p.id, title: p.title, handle: p.handle })
              job.importedCount++
            }
          } catch (singleErr: any) {
            job.errors.push({
              title: singleItem.title,
              message: singleErr?.message || "Failed to import rug",
            })
          } finally {
            job.processed++
          }
        }
      }
    }

    job.currentTitle = ""
    job.status = "completed"
    job.finishedAt = Date.now()
  } catch (err: any) {
    job.status = "failed"
    job.errorMessage = err?.message || "Background import job failed"
    job.finishedAt = Date.now()
  }
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const clear = req.query.clear === "1"
  const current = getActiveJob()
  if (clear && current && current.status !== "running") {
    setActiveJob(null)
    return res.json({ job: null })
  }
  return res.json({ job: current })
}

export const DELETE = async (_req: MedusaRequest, res: MedusaResponse) => {
  const current = getActiveJob()
  if (current && current.status === "running") {
    return res.status(409).json({ message: "Cannot dismiss while an import is running." })
  }
  setActiveJob(null)
  return res.json({ cleared: true })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = (req.body || {}) as EtsyImportBody

  if (body?.mode === "preview") {
    if (!body.csvText || typeof body.csvText !== "string") {
      res.status(400).json({ message: "Missing csvText for preview." })
      return
    }
    const parsedItems = parseEtsyListingsCsv(body.csvText)
    const { existingHandles, existingTitles, existingEtsySkus } = await loadExistingCatalogLookup(req.scope)

    let alreadyListedCount = 0
    const items = parsedItems.map((item) => {
      const handleMatch = existingHandles.has(item.handle.toLowerCase())
      const titleMatch = existingTitles.has(normalizeTitleKey(item.title))
      const skuMatch = item.sku ? existingEtsySkus.has(item.sku.toLowerCase()) : false
      const alreadyExists = handleMatch || titleMatch || skuMatch
      if (alreadyExists) alreadyListedCount++
      return {
        ...item,
        alreadyExists,
        matchReason: handleMatch ? "handle" : titleMatch ? "title" : skuMatch ? "sku" : undefined,
      }
    })

    res.json({
      total: items.length,
      alreadyListedCount,
      newCount: items.length - alreadyListedCount,
      items,
    })
    return
  }

  if (body?.mode === "import") {
    const existing = getActiveJob()
    if (existing && existing.status === "running") {
      return res.status(409).json({
        message: "An Etsy import is already running in the background.",
        job: existing,
      })
    }

    const items = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) {
      res.status(400).json({ message: "No parsed Etsy items provided for import." })
      return
    }

    const job: EtsyImportJobState = {
      jobId: crypto.randomUUID(),
      status: "running",
      fileName: typeof body.fileName === "string" ? body.fileName : "Etsy CSV",
      totalInCsv: Number(body.totalInCsv || items.length),
      totalToProcess: items.length,
      processed: 0,
      importedCount: 0,
      skippedCount: 0,
      currentTitle: items[0]?.title || "Starting import...",
      errors: [],
      createdProducts: [],
      startedAt: Date.now(),
      finishedAt: null,
    }
    setActiveJob(job)

    // Run in background on the server so switching Admin tabs never hides or loses progress
    void runBackgroundImportJob(job, req.scope, items, Boolean(body.publish))

    return res.status(202).json({ job })
  }

  res.status(400).json({ message: "Invalid mode. Use 'preview' or 'import'." })
}
