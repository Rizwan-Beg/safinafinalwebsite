import { authenticate, defineMiddlewares } from "@medusajs/framework/http"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import cors from "cors"

const parseCorsOrigins = (envVar?: string, defaults: string[] = []) => {
  if (!envVar) return defaults
  return envVar.split(",").map((s) => s.trim()).filter(Boolean)
}

const storeCorsOrigins = parseCorsOrigins(process.env.STORE_CORS, [
  "http://localhost:3000",
  "http://localhost:3001",
])

const adminCorsOrigins = parseCorsOrigins(process.env.ADMIN_CORS, [
  "http://localhost:9000",
  "http://127.0.0.1:9000",
])

const storeCorsOptions = {
  origin: storeCorsOrigins,
  credentials: true,
}

const adminCspMiddleware = (_req: MedusaRequest, res: MedusaResponse, next: any) => {
  // Allow Cloudinary/remote thumbnails inside Medusa Admin dashboard only
  res.setHeader(
    "Content-Security-Policy",
    "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; img-src * data: blob: 'unsafe-inline';"
  )
  next()
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin*",
      middlewares: [adminCspMiddleware, cors({ origin: adminCorsOrigins, credentials: true })],
    },
    {
      matcher: "/store/favorites*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"]),
      ],
    },
    {
      matcher: "/store/razorpay-order*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      matcher: "/store/razorpay-verify*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      method: ["POST"],
      matcher: "/store/razorpay-webhook*",
      bodyParser: { preserveRawBody: true },
    },
    {
      method: ["POST"],
      matcher: "/webhooks/whatsapp*",
      bodyParser: { preserveRawBody: true },
    },
    {
      matcher: "/store/appointments*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      matcher: "/store/contact*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/chat*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/hero-slider*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/announcement*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/blogs*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/quotes*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/cms*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/faqs*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/guides*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/analytics*",
      middlewares: [cors(storeCorsOptions)],
    },
    {
      matcher: "/store/visualizations*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      method: ["POST"],
      matcher: "/admin/uploads",
      bodyParser: { sizeLimit: "50mb" },
    },
    {
      method: ["POST"],
      matcher: "/admin/etsy-import",
      bodyParser: { sizeLimit: "20mb" },
    },
  ],
})
