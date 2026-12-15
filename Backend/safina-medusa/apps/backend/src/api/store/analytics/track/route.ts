import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ANALYTICS_MODULE } from "../../../../modules/analytics"

const ALLOWED_EVENTS = new Set([
  "page_view",
  "product_view",
  "add_to_cart",
  "checkout_start",
  "search",
  "visualizer_use",
])

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = (req.body || {}) as {
    event_type?: string
    session_id?: string
    path?: string
    product_id?: string
    product_title?: string
    search_query?: string
    metadata?: Record<string, any>
  }

  if (!body.event_type || !ALLOWED_EVENTS.has(body.event_type)) {
    return res.status(400).json({ error: "Invalid event_type" })
  }

  const actorId = ((req as any).auth_context?.actor_id as string | undefined) || null
  const sessionId = String(body.session_id || "anon").slice(0, 128)

  let safeMetadata: Record<string, any> | null = null
  if (body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)) {
    const serialized = JSON.stringify(body.metadata)
    if (serialized.length <= 2048) {
      safeMetadata = body.metadata
    }
  }

  try {
    const analyticsService = req.scope.resolve(ANALYTICS_MODULE) as any
    await analyticsService.createStorefrontEvents({
      event_type: body.event_type,
      session_id: sessionId,
      customer_id: actorId,
      path: body.path ? String(body.path).slice(0, 300) : null,
      product_id: body.product_id ? String(body.product_id).slice(0, 128) : null,
      product_title: body.product_title ? String(body.product_title).slice(0, 200) : null,
      search_query: body.search_query ? String(body.search_query).slice(0, 200) : null,
      metadata: safeMetadata,
    })
    return res.json({ ok: true })
  } catch {
    return res.status(500).json({ error: "Failed to track event" })
  }
}
