import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { VISUALIZER_MODULE } from "../../../modules/visualizer"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const authenticatedCustomerId = (req as any).auth_context?.actor_id as string | undefined
  if (!authenticatedCustomerId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const visualizerModuleService = req.scope.resolve(VISUALIZER_MODULE)

  const body = req.body as {
    customer_name?: string
    image_url?: string
  }

  if (!body?.image_url || typeof body.image_url !== "string") {
    return res.status(400).json({ error: "image_url is required" })
  }

  const result = await visualizerModuleService.createVisualizerResults({
    customer_id: authenticatedCustomerId,
    customer_name: typeof body.customer_name === "string" ? body.customer_name : "",
    image_url: body.image_url,
  })

  res.json({
    visualizer_result: result,
  })
}

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const authenticatedCustomerId = (req as any).auth_context?.actor_id as string | undefined
  if (!authenticatedCustomerId) {
    return res.status(401).json({ error: "Authentication required" })
  }

  const visualizerModuleService = req.scope.resolve(VISUALIZER_MODULE)

  const results = await visualizerModuleService.listVisualizerResults({
    customer_id: authenticatedCustomerId,
  })

  res.json({
    visualizations: results,
  })
}

