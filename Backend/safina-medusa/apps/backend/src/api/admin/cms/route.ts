import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CMS_MODULE } from "../../../modules/cms"
import { DEFAULT_CMS_DATA } from "../../../utils/cms-defaults"

function mergeWithDefaults(namespace: string, entries: any[]) {
  const nsDefaults = DEFAULT_CMS_DATA[namespace] || {}
  const result: Record<string, any> = {}

  for (const [key, defaultVal] of Object.entries(nsDefaults)) {
    result[key] = defaultVal
  }

  for (const entry of entries) {
    if (entry.namespace === namespace) {
      result[entry.key] = {
        ...(nsDefaults[entry.key] || {}),
        ...(entry.data || {}),
        _id: entry.id,
        _is_active: entry.is_active,
        _updated_at: entry.updated_at,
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
      entry: {
        namespace,
        key,
        data: entry ? { ...defaultVal, ...(entry.data || {}) } : defaultVal,
        is_active: entry ? entry.is_active : true,
        id: entry?.id || null,
      },
    })
  }

  if (namespace) {
    return res.json({
      namespace,
      data: mergeWithDefaults(namespace, entries),
      entries,
    })
  }

  return res.json({
    homepage: mergeWithDefaults("homepage", entries),
    navigation: mergeWithDefaults("navigation", entries),
    page: mergeWithDefaults("page", entries),
    entries,
  })
}

export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const cmsService = req.scope.resolve(CMS_MODULE) as any as any
  const body = (req.body || {}) as {
    namespace: string
    key: string
    title?: string
    data: Record<string, any>
    is_active?: boolean
    sort_order?: number
  }

  if (!body.namespace || !body.key) {
    return res.status(400).json({ message: "namespace and key are required" })
  }

  const existing = await cmsService.listCmsEntries({
    namespace: body.namespace,
    key: body.key,
  })

  let entry
  if (existing.length > 0) {
    entry = await cmsService.updateCmsEntries({
      id: existing[0].id,
      title: body.title ?? existing[0].title,
      data: body.data ?? existing[0].data,
      is_active: body.is_active ?? existing[0].is_active,
      sort_order: body.sort_order ?? existing[0].sort_order,
    })
  } else {
    entry = await cmsService.createCmsEntries({
      namespace: body.namespace,
      key: body.key,
      title: body.title || body.key,
      data: body.data || {},
      is_active: body.is_active ?? true,
      sort_order: body.sort_order ?? 0,
    })
  }

  return res.json({ entry, success: true })
}
