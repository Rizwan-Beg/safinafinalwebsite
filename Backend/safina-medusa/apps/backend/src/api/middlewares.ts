import { authenticate, defineMiddlewares } from "@medusajs/framework/http"
import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import cors from "cors"
import { createRateLimiter } from "../utils/rate-limiter"

const isProd = process.env.NODE_ENV === "production"

const parseCorsOrigins = (envVar?: string, defaults: string[] = []) => {
  if (!envVar) return defaults
  return envVar.split(",").map((s) => s.trim()).filter(Boolean)
}

const storeCorsOrigins = parseCorsOrigins(
  process.env.STORE_CORS,
  isProd ? [] : ["http://localhost:3000", "http://localhost:3001"]
)

const adminCorsOrigins = parseCorsOrigins(
  process.env.ADMIN_CORS,
  isProd ? [] : ["http://localhost:9000", "http://127.0.0.1:9000"]
)

const storeCorsOptions = {
  origin: storeCorsOrigins,
  credentials: true,
}

const securityHeadersMiddleware = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
  res.setHeader("X-Frame-Options", "SAMEORIGIN")
  if (isProd) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
  }
  next()
}

const adminCspMiddleware = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const connectSources = [
    "'self'",
    ...adminCorsOrigins,
    ...storeCorsOrigins,
    "https://api.razorpay.com",
    "https://api.cloudinary.com",
    ...(isProd ? [] : ["http://localhost:*", "http://127.0.0.1:*", "ws://localhost:*"]),
  ]
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://res.cloudinary.com https://images.unsplash.com https://i.etsystatic.com",
      `connect-src ${Array.from(new Set(connectSources)).join(" ")}`,
      "frame-ancestors 'self'",
    ].join("; ")
  )
  next()
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: "auth",
  message: "Too many authentication attempts. Please try again in 15 minutes.",
})

const paymentRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 20,
  keyPrefix: "payment",
  message: "Too many payment attempts. Please wait a few minutes.",
})

const leadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  keyPrefix: "lead",
  message: "Too many submissions. Please wait a few minutes before trying again.",
})

const chatRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyPrefix: "chat",
  message: "You are sending messages too quickly. Please wait a moment.",
})

const analyticsRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: "analytics",
})

export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin*",
      middlewares: [
        securityHeadersMiddleware,
        adminCspMiddleware,
        cors({ origin: adminCorsOrigins, credentials: true }),
      ],
    },
    {
      matcher: "/store*",
      middlewares: [securityHeadersMiddleware],
    },
    {
      matcher: "/auth*",
      middlewares: [securityHeadersMiddleware, authRateLimiter],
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
        paymentRateLimiter,
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      matcher: "/store/razorpay-verify*",
      middlewares: [
        cors(storeCorsOptions),
        paymentRateLimiter,
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      method: ["POST"],
      matcher: "/integrations/razorpay/webhook*",
      bodyParser: { preserveRawBody: true },
    },
    {
      matcher: "/store/appointments*",
      middlewares: [
        cors(storeCorsOptions),
        leadRateLimiter,
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      matcher: "/store/contact*",
      middlewares: [cors(storeCorsOptions), leadRateLimiter],
    },
    {
      matcher: "/store/chat*",
      middlewares: [
        cors(storeCorsOptions),
        chatRateLimiter,
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      method: ["POST"],
      matcher: "/store/chat*",
      bodyParser: { sizeLimit: "8mb" },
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
      middlewares: [cors(storeCorsOptions), leadRateLimiter],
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
      middlewares: [
        cors(storeCorsOptions),
        analyticsRateLimiter,
        authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true }),
      ],
    },
    {
      matcher: "/store/visualizations*",
      middlewares: [
        cors(storeCorsOptions),
        authenticate("customer", ["session", "bearer"]),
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
