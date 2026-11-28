import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { FAVORITE_MODULE } from "../../../modules/favorite"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const actorId = (req as any).auth_context?.actor_id as string | undefined
  if (!actorId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const service = req.scope.resolve(FAVORITE_MODULE)
  const favorites = await service.listFavorites({ customer_id: actorId })
  res.json({ favorites })
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const actorId = (req as any).auth_context?.actor_id as string | undefined
  if (!actorId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const service = req.scope.resolve(FAVORITE_MODULE)
  const {
    customer_name,
    customer_email,
    product_id,
    product_handle,
    product_title,
    product_thumbnail,
  } = req.body as any

  if (!product_id || typeof product_id !== "string") {
    return res.status(400).json({ error: "Missing product_id" })
  }

  // Check if already exists for the authenticated customer
  const existing = await service.listFavorites({ customer_id: actorId, product_id })
  if (existing.length > 0) {
    return res.json({ favorite: existing[0] })
  }

  const favorite = await service.createFavorites({
    customer_id: actorId,
    customer_name: customer_name || null,
    customer_email: customer_email || null,
    product_id,
    product_handle: product_handle || "",
    product_title: product_title || "Unknown Product",
    product_thumbnail: product_thumbnail || null,
  })

  res.json({ favorite })
}

export const DELETE = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const actorId = (req as any).auth_context?.actor_id as string | undefined
  if (!actorId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const service = req.scope.resolve(FAVORITE_MODULE)
  const product_id = req.query.product_id as string

  if (!product_id) {
    return res.status(400).json({ error: "Missing product_id" })
  }

  const existing = await service.listFavorites({ customer_id: actorId, product_id })
  for (const fav of existing) {
    await service.deleteFavorites(fav.id)
  }

  res.json({ success: true })
}
