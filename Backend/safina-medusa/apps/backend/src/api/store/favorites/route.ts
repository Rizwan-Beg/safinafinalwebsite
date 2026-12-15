import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { FAVORITE_MODULE } from "../../../modules/favorite"
import { sanitizeSafeHttpUrl } from "../../../utils/email"

function sanitizeThumbnail(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null
  const trimmed = url.trim()
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.slice(0, 500)
  }
  const safe = sanitizeSafeHttpUrl(trimmed, "")
  return safe ? safe.slice(0, 500) : null
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const actorId = (req as any).auth_context?.actor_id as string | undefined
  if (!actorId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  try {
    const service = req.scope.resolve(FAVORITE_MODULE)
    const favorites = await service.listFavorites({ customer_id: actorId })
    return res.json({ favorites })
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to load favorites" })
  }
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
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
  } = (req.body || {}) as any

  if (!product_id || typeof product_id !== "string" || product_id.length > 128) {
    return res.status(400).json({ error: "Missing or invalid product_id" })
  }

  try {
    const existing = await service.listFavorites({ customer_id: actorId, product_id })
    if (existing.length > 0) {
      return res.json({ favorite: existing[0] })
    }

    const favorite = await service.createFavorites({
      customer_id: actorId,
      customer_name: typeof customer_name === "string" ? customer_name.trim().slice(0, 120) : null,
      customer_email: typeof customer_email === "string" ? customer_email.trim().slice(0, 160) : null,
      product_id: product_id.trim(),
      product_handle: typeof product_handle === "string" ? product_handle.trim().slice(0, 200) : "",
      product_title: typeof product_title === "string" ? product_title.trim().slice(0, 200) : "Unknown Product",
      product_thumbnail: sanitizeThumbnail(product_thumbnail),
    })

    return res.json({ favorite })
  } catch {
    return res.status(500).json({ error: "Failed to save favorite" })
  }
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const actorId = (req as any).auth_context?.actor_id as string | undefined
  if (!actorId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const service = req.scope.resolve(FAVORITE_MODULE)
  const product_id = req.query.product_id as string

  if (!product_id || product_id.length > 128) {
    return res.status(400).json({ error: "Missing or invalid product_id" })
  }

  try {
    const existing = await service.listFavorites({ customer_id: actorId, product_id })
    for (const fav of existing) {
      await service.deleteFavorites(fav.id)
    }
    return res.json({ success: true })
  } catch {
    return res.status(500).json({ error: "Failed to remove favorite" })
  }
}
