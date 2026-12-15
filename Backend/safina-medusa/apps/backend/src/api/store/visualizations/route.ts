import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { VISUALIZER_MODULE } from "../../../modules/visualizer"
import { sanitizeSafeHttpUrl } from "../../../utils/email"

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null
  const trimmed = url.trim()
  if (trimmed.length > 1000) return null
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed
  }
  return sanitizeSafeHttpUrl(trimmed, "") || null
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const authenticatedCustomerId = (req as any).auth_context?.actor_id as string | undefined
  if (!authenticatedCustomerId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const visualizerModuleService = req.scope.resolve(VISUALIZER_MODULE)

  const body = (req.body || {}) as {
    customer_name?: string
    image_url?: string
  }

  const safeUrl = sanitizeImageUrl(body?.image_url)
  if (!safeUrl) {
    return res.status(400).json({ error: "A valid HTTP/HTTPS or relative image_url is required" })
  }

  try {
    const result = await visualizerModuleService.createVisualizerResults({
      customer_id: authenticatedCustomerId,
      customer_name: typeof body.customer_name === "string" ? body.customer_name.trim().slice(0, 120) : "",
      image_url: safeUrl,
    })

    return res.json({ visualizer_result: result })
  } catch {
    return res.status(500).json({ error: "Failed to save visualization" })
  }
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const authenticatedCustomerId = (req as any).auth_context?.actor_id as string | undefined
  if (!authenticatedCustomerId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  try {
    const visualizerModuleService = req.scope.resolve(VISUALIZER_MODULE)
    const results = await visualizerModuleService.listVisualizerResults({
      customer_id: authenticatedCustomerId,
    })
    return res.json({ visualizations: results })
  } catch {
    return res.status(500).json({ error: "Failed to load visualizations" })
  }
}
