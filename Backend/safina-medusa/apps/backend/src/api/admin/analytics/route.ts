import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { ANALYTICS_MODULE } from "../../../modules/analytics"
import { FAVORITE_MODULE } from "../../../modules/favorite"
import { APPOINTMENT_MODULE } from "../../../modules/appointment"
import { VISUALIZER_MODULE } from "../../../modules/visualizer"
import { CHATBOT_MODULE } from "../../../modules/chatbot"

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : 0
  return Math.round(((current - previous) / previous) * 1000) / 10
}

function toDayKey(dateInput: string | Date): string {
  const d = new Date(dateInput)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function safeNum(val: any): number {
  if (typeof val === "number" && !Number.isNaN(val)) return val
  if (val && typeof val === "object" && "value" in val) return Number(val.value) || 0
  const n = Number(val)
  return Number.isNaN(n) ? 0 : n
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { range = "30d", startDate, endDate } = req.query as {
    range?: string
    startDate?: string
    endDate?: string
  }

  const now = new Date()
  let end = endDate ? new Date(endDate) : new Date(now)
  end.setHours(23, 59, 59, 999)

  let days = 30
  if (range === "7d") days = 7
  else if (range === "30d") days = 30
  else if (range === "90d") days = 90
  else if (range === "365d" || range === "12m") days = 365

  let start = startDate ? new Date(startDate) : new Date(end.getTime() - (days - 1) * 86400000)
  start.setHours(0, 0, 0, 0)

  const periodMs = Math.max(86400000, end.getTime() - start.getTime() + 1)
  const prevEnd = new Date(start.getTime() - 1)
  const prevStart = new Date(prevEnd.getTime() - periodMs + 1)

  const query = req.scope.resolve("query") as any
  const customerService = req.scope.resolve(Modules.CUSTOMER)
  const productService = req.scope.resolve(Modules.PRODUCT)
  const analyticsService = req.scope.resolve(ANALYTICS_MODULE) as any
  const favoriteService = req.scope.resolve(FAVORITE_MODULE)
  const appointmentService = req.scope.resolve(APPOINTMENT_MODULE)
  const visualizerService = req.scope.resolve(VISUALIZER_MODULE)
  const chatbotService = req.scope.resolve(CHATBOT_MODULE)

  const [
    ordersGraph,
    cartsGraph,
    allCustomers,
    allProducts,
    allEvents,
    allFavorites,
    allAppointments,
    allVisualizations,
    allConversations,
  ] = await Promise.all([
    query
      .graph({
        entity: "order",
        fields: [
          "id",
          "display_id",
          "status",
          "currency_code",
          "created_at",
          "customer_id",
          "total",
          "metadata",
          "summary.*",
          "items.*",
        ],
      })
      .catch(() => ({ data: [] })),
    query
      .graph({
        entity: "cart",
        fields: ["id", "email", "currency_code", "completed_at", "created_at", "updated_at", "items.*"],
      })
      .catch(() => ({ data: [] })),
    customerService.listCustomers({}, { take: 5000 }).catch(() => []),
    productService.listProducts({}, { take: 2000, relations: ["categories"] }).catch(() => []),
    analyticsService.listStorefrontEvents({}, { take: 20000 }).catch(() => []),
    favoriteService.listFavorites({}, { take: 5000 }).catch(() => []),
    appointmentService.listAppointments({}, { take: 2000 }).catch(() => []),
    visualizerService.listVisualizerResults({}, { take: 2000 }).catch(() => []),
    chatbotService.listConversations({}, { take: 2000 }).catch(() => []),
  ])

  const allOrders = ordersGraph?.data || []
  const allCarts = cartsGraph?.data || []

  const inPeriod = (dt: any, s: Date, e: Date) => {
    if (!dt) return false
    const t = new Date(dt).getTime()
    return t >= s.getTime() && t <= e.getTime()
  }

  // Orders filtering (exclude canceled orders from gross sales)
  const validOrders = allOrders.filter((o: any) => o.status !== "canceled")
  const currOrders = validOrders.filter((o: any) => inPeriod(o.created_at, start, end))
  const prevOrders = validOrders.filter((o: any) => inPeriod(o.created_at, prevStart, prevEnd))

  const orderPriceDivisor = (o: any) => {
    const meta = o?.metadata || {}
    return meta.price_unit !== "inr_major" &&
      (meta.source === "razorpay_custom_flow" || meta.source === "razorpay_webhook")
      ? 100
      : 1
  }

  const calcOrderTotal = (o: any) => {
    const metaPaidPaise = safeNum(o?.metadata?.paid_paise)
    if (metaPaidPaise > 0) return Math.round(metaPaidPaise / 100)
    const div = orderPriceDivisor(o)
    const summaryTotal = safeNum(o.summary?.current_order_total ?? o.summary?.original_order_total)
    if (summaryTotal > 0) return Math.round(summaryTotal / div)
    const t = safeNum(o.total)
    if (t > 0) return Math.round(t / div)
    return (o.items || []).reduce(
      (acc: number, it: any) => acc + Math.round((safeNum(it.unit_price) * safeNum(it.quantity)) / div),
      0
    )
  }

  const currRevenue = currOrders.reduce((s: number, o: any) => s + calcOrderTotal(o), 0)
  const prevRevenue = prevOrders.reduce((s: number, o: any) => s + calcOrderTotal(o), 0)
  const currAov = currOrders.length > 0 ? currRevenue / currOrders.length : 0
  const prevAov = prevOrders.length > 0 ? prevRevenue / prevOrders.length : 0

  // Events & Traffic
  const currEvents = allEvents.filter((ev: any) => inPeriod(ev.created_at, start, end))
  const prevEvents = allEvents.filter((ev: any) => inPeriod(ev.created_at, prevStart, prevEnd))

  const currPageViews = currEvents.filter((e: any) => e.event_type === "page_view")
  const prevPageViews = prevEvents.filter((e: any) => e.event_type === "page_view")
  const currSessions = new Set(currPageViews.map((e: any) => e.session_id)).size
  const prevSessions = new Set(prevPageViews.map((e: any) => e.session_id)).size

  const currConvRate = currSessions > 0 ? Math.round((currOrders.length / currSessions) * 10000) / 100 : 0
  const prevConvRate = prevSessions > 0 ? Math.round((prevOrders.length / prevSessions) * 10000) / 100 : 0

  // Customers
  const currNewCustomers = allCustomers.filter((c: any) => inPeriod(c.created_at, start, end)).length
  const prevNewCustomers = allCustomers.filter((c: any) => inPeriod(c.created_at, prevStart, prevEnd)).length

  const ordersByCustomer: Record<string, number> = {}
  validOrders.forEach((o: any) => {
    if (o.customer_id) {
      ordersByCustomer[o.customer_id] = (ordersByCustomer[o.customer_id] || 0) + 1
    }
  })
  const repeatCustomers = Object.values(ordersByCustomer).filter((cnt) => cnt > 1).length
  const totalBuyingCustomers = Object.keys(ordersByCustomer).length
  const repeatRate = totalBuyingCustomers > 0 ? Math.round((repeatCustomers / totalBuyingCustomers) * 1000) / 10 : 0

  // Abandoned Carts (not completed, has items)
  const abandonedCartsList = allCarts
    .filter((c: any) => !c.completed_at && Array.isArray(c.items) && c.items.length > 0)
    .sort((a: any, b: any) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime())

  const abandonedValue = abandonedCartsList.reduce((sum: number, c: any) => {
    const cartSum = (c.items || []).reduce((acc: number, it: any) => acc + safeNum(it.unit_price) * safeNum(it.quantity), 0)
    return sum + cartSum
  }, 0)

  // Daily Time Series
  const dayBuckets: Record<string, { date: string; revenue: number; orders: number; views: number }> = {}
  const cursor = new Date(start)
  while (cursor <= end) {
    const k = toDayKey(cursor)
    dayBuckets[k] = { date: k, revenue: 0, orders: 0, views: 0 }
    cursor.setDate(cursor.getDate() + 1)
  }

  currOrders.forEach((o: any) => {
    const k = toDayKey(o.created_at)
    if (dayBuckets[k]) {
      dayBuckets[k].revenue += calcOrderTotal(o)
      dayBuckets[k].orders += 1
    }
  })

  currPageViews.forEach((ev: any) => {
    const k = toDayKey(ev.created_at)
    if (dayBuckets[k]) {
      dayBuckets[k].views += 1
    }
  })

  const dailySeries = Object.values(dayBuckets)

  // Top-selling products
  const productLookup: Record<string, any> = {}
  allProducts.forEach((p: any) => {
    productLookup[p.id] = p
  })

  const productSalesMap: Record<string, { product_id: string; title: string; thumbnail: string | null; units: number; revenue: number }> = {}
  const materialSalesMap: Record<string, { label: string; units: number; revenue: number }> = {}
  const currencySalesMap: Record<string, { currency: string; orders: number; revenue: number }> = {}

  currOrders.forEach((o: any) => {
    const curr = (o.currency_code || "inr").toUpperCase()
    if (!currencySalesMap[curr]) currencySalesMap[curr] = { currency: curr, orders: 0, revenue: 0 }
    currencySalesMap[curr].orders += 1
    currencySalesMap[curr].revenue += calcOrderTotal(o)

    const div = orderPriceDivisor(o)
    ;(o.items || []).forEach((it: any) => {
      const pid = it.product_id || it.title || "unknown"
      const qty = safeNum(it.quantity) || 1
      const rev = Math.round((safeNum(it.unit_price) * qty) / div)
      if (!productSalesMap[pid]) {
        productSalesMap[pid] = {
          product_id: pid,
          title: it.product_title || it.title || "Untitled Rug",
          thumbnail: it.thumbnail || productLookup[pid]?.thumbnail || null,
          units: 0,
          revenue: 0,
        }
      }
      productSalesMap[pid].units += qty
      productSalesMap[pid].revenue += rev

      const prod = productLookup[pid]
      const material = (prod?.metadata?.material as string) || "Uncategorized"
      if (!materialSalesMap[material]) materialSalesMap[material] = { label: material, units: 0, revenue: 0 }
      materialSalesMap[material].units += qty
      materialSalesMap[material].revenue += rev
    })
  })

  const topSellingProducts = Object.values(productSalesMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10)

  const salesByMaterial = Object.values(materialSalesMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8)

  const salesByCurrency = Object.values(currencySalesMap).sort((a, b) => b.revenue - a.revenue)

  // Top Wishlisted Products
  const favMap: Record<string, { product_id: string; title: string; thumbnail: string | null; count: number }> = {}
  allFavorites.forEach((f: any) => {
    if (!favMap[f.product_id]) {
      favMap[f.product_id] = {
        product_id: f.product_id,
        title: f.product_title,
        thumbnail: f.product_thumbnail || null,
        count: 0,
      }
    }
    favMap[f.product_id].count += 1
  })
  const topWishlisted = Object.values(favMap).sort((a, b) => b.count - a.count).slice(0, 8)

  // Top Viewed Products & Funnel
  const prodViewMap: Record<string, { product_id: string; title: string; views: number }> = {}
  const searchQueryMap: Record<string, number> = {}

  currEvents.forEach((ev: any) => {
    if (ev.event_type === "product_view" && ev.product_id) {
      if (!prodViewMap[ev.product_id]) {
        prodViewMap[ev.product_id] = {
          product_id: ev.product_id,
          title: ev.product_title || productLookup[ev.product_id]?.title || ev.product_id,
          views: 0,
        }
      }
      prodViewMap[ev.product_id].views += 1
    }
    if (ev.event_type === "search" && ev.search_query) {
      const q = ev.search_query.toLowerCase().trim()
      searchQueryMap[q] = (searchQueryMap[q] || 0) + 1
    }
  })

  const funnel = {
    visits: currSessions,
    productViews: new Set(currEvents.filter((e: any) => e.event_type === "product_view").map((e: any) => e.session_id)).size,
    addToCarts: new Set(currEvents.filter((e: any) => e.event_type === "add_to_cart").map((e: any) => e.session_id)).size,
    checkoutStarts: new Set(currEvents.filter((e: any) => e.event_type === "checkout_start").map((e: any) => e.session_id)).size,
    orders: currOrders.length,
  }

  const topViewedProducts = Object.values(prodViewMap).sort((a, b) => b.views - a.views).slice(0, 8)
  const topSearches = Object.entries(searchQueryMap)
    .map(([query, count]) => ({ query, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)

  return res.json({
    range: {
      label: range,
      start: start.toISOString(),
      end: end.toISOString(),
    },
    kpis: {
      revenue: { value: Math.round(currRevenue * 100) / 100, change: pctChange(currRevenue, prevRevenue) },
      orders: { value: currOrders.length, change: pctChange(currOrders.length, prevOrders.length) },
      aov: { value: Math.round(currAov * 100) / 100, change: pctChange(currAov, prevAov) },
      sessions: { value: currSessions, pageViews: currPageViews.length, change: pctChange(currSessions, prevSessions) },
      conversionRate: { value: currConvRate, change: pctChange(currConvRate, prevConvRate) },
      newCustomers: {
        value: currNewCustomers,
        total: allCustomers.length,
        repeatRate,
        change: pctChange(currNewCustomers, prevNewCustomers),
      },
      abandonedCarts: {
        count: abandonedCartsList.length,
        value: Math.round(abandonedValue * 100) / 100,
      },
    },
    dailySeries,
    funnel,
    topSellingProducts,
    topViewedProducts,
    topWishlisted,
    salesByMaterial,
    salesByCurrency,
    topSearches,
    abandonedCarts: abandonedCartsList.slice(0, 15).map((c: any) => ({
      id: c.id,
      email: c.email || "Guest",
      currency: (c.currency_code || "inr").toUpperCase(),
      itemCount: (c.items || []).reduce((acc: number, it: any) => acc + (safeNum(it.quantity) || 1), 0),
      total: (c.items || []).reduce((acc: number, it: any) => acc + safeNum(it.unit_price) * safeNum(it.quantity), 0),
      updatedAt: c.updated_at || c.created_at,
    })),
    engagement: {
      totalProducts: allProducts.length,
      totalFavorites: allFavorites.length,
      appointmentsTotal: allAppointments.length,
      appointmentsPending: allAppointments.filter((a: any) => a.status === "Pending").length,
      visualizationsTotal: allVisualizations.length,
      chatConversations: allConversations.length,
      chatNeedsHuman: allConversations.filter((c: any) => c.status === "agent_active").length,
    },
  })
}
