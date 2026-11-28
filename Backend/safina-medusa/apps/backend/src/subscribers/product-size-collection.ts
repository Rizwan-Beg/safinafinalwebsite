import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createCollectionsWorkflow } from "@medusajs/medusa/core-flows"

export default async function productSizeCollectionHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  if (!data?.id) return

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const productModuleService = container.resolve(Modules.PRODUCT)

  try {
    const { data: products } = await query.graph({
      entity: "product",
      fields: ["id", "collection_id", "metadata", "options.title", "options.values.value"],
      filters: { id: data.id },
    })

    const product = products?.[0]
    if (!product || product.collection_id) return

    const sizeOption = product.options?.find(
      (o: any) => o?.title?.toLowerCase() === "size"
    )
    const sizeFromOption = sizeOption?.values?.[0]?.value
    const sizeFromMetadata =
      typeof product.metadata?.size === "string" ? product.metadata.size : ""

    const sizeTitle = (sizeFromOption || sizeFromMetadata || "").trim().toUpperCase()
    if (!sizeTitle) return

    const { data: existingCollections } = await query.graph({
      entity: "product_collection",
      fields: ["id", "title"],
    })

    let collectionId = existingCollections?.find(
      (c: any) => c.title?.toLowerCase() === sizeTitle.toLowerCase()
    )?.id

    if (!collectionId) {
      const { result: created } = await createCollectionsWorkflow(container).run({
        input: {
          collections: [{ title: sizeTitle }],
        },
      })
      collectionId = created?.[0]?.id
    }

    if (collectionId) {
      await productModuleService.updateProducts(product.id, {
        collection_id: collectionId,
      })
    }
  } catch (err) {
    console.warn("Auto-assign size collection skipped:", err)
  }
}

export const config: SubscriberConfig = {
  event: "product.created",
}

