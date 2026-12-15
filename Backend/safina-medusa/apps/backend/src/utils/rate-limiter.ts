import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

interface RateLimitBucket {
  count: number
  resetAt: number
}

export interface RateLimiterOptions {
  windowMs: number
  max: number
  keyPrefix: string
  message?: string
}

const MAX_BUCKETS_PER_LIMITER = 10_000

function getClientIp(req: MedusaRequest): string {
  if (process.env.TRUST_PROXY === "true") {
    const xff = req.headers["x-forwarded-for"]
    if (typeof xff === "string" && xff.trim()) {
      return xff.split(",")[0].trim()
    }
  }
  return req.ip || req.socket?.remoteAddress || "unknown"
}

export function createRateLimiter(opts: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>()
  let lastSweep = Date.now()

  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const now = Date.now()

    // Periodic sweep of expired buckets to keep memory bounded
    if (now - lastSweep > opts.windowMs || buckets.size > MAX_BUCKETS_PER_LIMITER) {
      lastSweep = now
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) {
          buckets.delete(k)
        }
      }
      // Hard cap fallback if under heavy spray attack
      if (buckets.size >= MAX_BUCKETS_PER_LIMITER) {
        const overflow = buckets.size - Math.floor(MAX_BUCKETS_PER_LIMITER * 0.8)
        let removed = 0
        for (const k of buckets.keys()) {
          buckets.delete(k)
          removed++
          if (removed >= overflow) break
        }
      }
    }

    const actorId = (req as any).auth_context?.actor_id
    const ip = getClientIp(req)
    const key = `${opts.keyPrefix}:${actorId || ip}`

    let bucket = buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + opts.windowMs }
      buckets.set(key, bucket)
    } else {
      bucket.count += 1
    }

    const remaining = Math.max(0, opts.max - bucket.count)
    res.setHeader("X-RateLimit-Limit", String(opts.max))
    res.setHeader("X-RateLimit-Remaining", String(remaining))
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)))

    if (bucket.count > opts.max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      res.setHeader("Retry-After", String(retryAfterSec))
      return res.status(429).json({
        error: opts.message || "Too many requests. Please wait a moment and try again.",
      })
    }

    return next()
  }
}
