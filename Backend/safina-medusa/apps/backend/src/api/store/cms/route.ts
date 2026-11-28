import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_CMS_DATA } from "../../../utils/cms-defaults"

function mergeNamespace(namespace: string, entries: any[]) {
  const nsDefaults = DEFAULT_CMS_DATA[namespace] || {}
  const result: Record<string, any> = {}

  for (const [key, defaultVal] of Object.entries(nsDefaults)) {
    result[key] = defaultVal
  }

  for (const entry of entries) {
    if (entry.namespace === namespace && entry.is_active !== false) {
      result[entry.key] = {
        ...(nsDefaults[entry.key] || {}),
        ...(entry.data || {}),
      }
    }
  }

  return result
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any
  const { namespace, key } = req.query as { namespace?: string; key?: string }

  const filters: Record<string, any> = {}
  if (namespace) filters.namespace = namespace
  if (key) filters.key = key

  const entries = await cmsService.listCmsEntries(filters, {
    order: { sort_order: "ASC" },
  })

  if (namespace && key) {
    const entry = entries[0]
    const defaultVal = DEFAULT_CMS_DATA[namespace]?.[key] || {}
    return res.json({
      data: entry && entry.is_active !== false ? { ...defaultVal, ...(entry.data || {}) } : defaultVal,
    })
  }

  if (namespace) {
    return res.json({ data: mergeNamespace(namespace, entries) })
  }

  return res.json({
    homepage: mergeNamespace("homepage", entries),
    navigation: mergeNamespace("navigation", entries),
    page: mergeNamespace("page", entries),
  })
}
