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
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = req.body as EtsyImportBody

  if (body?.mode === "preview") {
    if (!body.csvText || typeof body.csvText !== "string") {
      res.status(400).json({ message: "Missing csvText for preview." })
      return
    }
    const items = parseEtsyListingsCsv(body.csvText)
    res.json({ total: items.length, items })
    return
  }

  if (body?.mode === "import") {
    const items = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) {
      res.status(400).json({ message: "No parsed Etsy items provided for import." })
      return
    }

    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

    // 1. Resolve default shipping profile & sales channel
    const { data: shippingProfiles } = await query.graph({
      entity: "shipping_profile",
      fields: ["id", "name"],
    })
    const defaultShippingProfileId = shippingProfiles?.[0]?.id
    if (!defaultShippingProfileId) {
      res.status(400).json({
        message: "No shipping profile found in Medusa. Please create a default shipping profile first.",
      })
      return
    }

    const { data: salesChannels } = await query.graph({
      entity: "sales_channel",
      fields: ["id", "name"],
    })
    const defaultSalesChannelId = salesChannels?.[0]?.id

    // 2. Resolve existing product handles to avoid duplicates
    const { data: existingProducts } = await query.graph({
      entity: "product",
      fields: ["id", "handle"],
    })
    const existingHandles = new Set<string>(
      (existingProducts || []).map((p: any) => p.handle).filter(Boolean)
    )

    // 3. Resolve or create categories for techniques & materials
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
        const { result: createdCats } = await createProductCategoriesWorkflow(req.scope).run({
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

    // 3b. Resolve or create collections according to rug sizes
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
        const { result: createdCols } = await createCollectionsWorkflow(req.scope).run({
          input: {
            collections: missingCollections.map((title) => ({
              title,
            })),
          },
        })
        for (const col of createdCols || []) {
          collectionMap.set(col.title.toLowerCase(), col.id)
        }
      } catch (err) {
        console.warn("Could not auto-create some size collections:", err)
      }
    }

    // 4. Filter out duplicates and build Medusa product inputs
    const toCreate: ParsedEtsyRug[] = []
    let skippedCount = 0
    for (const item of items) {
      if (existingHandles.has(item.handle)) {
        skippedCount++
        continue
      }
      existingHandles.add(item.handle)
      toCreate.push(item)
    }

    const status = body.publish ? ProductStatus.PUBLISHED : ProductStatus.DRAFT
    const createdProducts: Array<{ id: string; title: string; handle: string }> = []
    const errors: Array<{ title: string; message: string }> = []

    const BATCH_SIZE = 10
    for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
      const batch = toCreate.slice(i, i + BATCH_SIZE)
      const productInputs = batch.map((item) => {
        const sizes = item.sizes.length > 0 ? item.sizes : ["Standard"]
        const categoryIds = [
          categoryMap.get(item.technique?.toLowerCase() || ""),
          categoryMap.get(item.material?.toLowerCase() || ""),
        ].filter((id): id is string => Boolean(id))

        const primarySize = (sizes[0] || "Standard").trim()
        const collectionId = collectionMap.get(primarySize.toLowerCase())

        return {
          title: item.title,
          handle: item.handle,
          description: item.description || item.title,
          status,
          shipping_profile_id: defaultShippingProfileId,
          ...(collectionId ? { collection_id: collectionId } : {}),
          ...(defaultSalesChannelId
            ? { sales_channels: [{ id: defaultSalesChannelId }] }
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
          variants: sizes.map((size, sIdx) => ({
            title: size,
            sku:
              sizes.length > 1
                ? generateSafinaSku(
                    item.technique,
                    size,
                    item.pattern,
                    100 + item.rowIndex + sIdx,
                    `${item.title} ${item.description}`
                  )
                : item.sku,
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
          })),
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
      })

      try {
        const { result } = await createProductsWorkflow(req.scope).run({
          input: { products: productInputs },
        })

        // Ensure inventory item + stock level (default qty = 1 or CSV quantity) for each created variant.
        // Note: createProductsWorkflow already auto-creates an inventory_item + link when manage_inventory: true,
        // so we reuse the existing inventory_item instead of blindly creating a duplicate SKU.
        try {
          const { data: stockLocations } = await query.graph({
            entity: "stock_location",
            fields: ["id"],
          })
          const defaultLocId = stockLocations?.[0]?.id
          if (defaultLocId) {
            const link = req.scope.resolve(ContainerRegistrationKeys.LINK) as any
            const inventoryModule = req.scope.resolve(Modules.INVENTORY) as any
            for (let pIdx = 0; pIdx < (result || []).length; pIdx++) {
              const createdProd = result[pIdx]
              const srcItem = batch[pIdx]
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
                      const { result: invItems } = await createInventoryItemsWorkflow(req.scope).run({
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
          }
        } catch (invErr) {
          console.warn("Etsy import inventory seeding warning:", invErr)
        }

        for (const p of result || []) {
          createdProducts.push({ id: p.id, title: p.title, handle: p.handle })
        }
      } catch (err: any) {
        for (const item of batch) {
          errors.push({
            title: item.title,
            message: err?.message || "Failed to import product batch",
          })
        }
      }
    }

    res.json({
      importedCount: createdProducts.length,
      skippedCount,
      errors,
      createdProducts,
    })
    return
  }

  res.status(400).json({ message: "Invalid mode. Use 'preview' or 'import'." })
}

