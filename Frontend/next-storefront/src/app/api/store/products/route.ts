import { NextRequest, NextResponse } from "next/server";

const FRESH_TTL_MS = 10 * 1000;
const STALE_TTL_MS = 60 * 1000;
const MAX_CACHE_REGIONS = 20;
const VALID_REGION_ID_RE = /^reg_[a-zA-Z0-9]{10,48}$/;

interface CacheEntry {
  products: unknown[];
  ts: number;
}

interface GlobalStoreCache {
  entries: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<unknown[]>>;
  defaultRegionId?: { id: string; ts: number };
}

const REGION_CACHE_TTL_MS = 5 * 60 * 1000;

const g = globalThis as unknown as { __safinaProductsApiCache?: GlobalStoreCache };
if (!g.__safinaProductsApiCache) {
  g.__safinaProductsApiCache = {
    entries: new Map(),
    inFlight: new Map(),
  };
}
const storeCache = g.__safinaProductsApiCache;

function getMedusaConfig() {
  const medusaBase = (
    process.env.MEDUSA_BACKEND_URL ||
    process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
    "http://127.0.0.1:9000"
  ).replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";
  return { medusaBase, publishableKey };
}

async function resolveDefaultRegionId(): Promise<string> {
  const cached = storeCache.defaultRegionId;
  if (cached && Date.now() - cached.ts < REGION_CACHE_TTL_MS) {
    return cached.id;
  }

  const { medusaBase, publishableKey } = getMedusaConfig();
  try {
    const res = await fetch(`${medusaBase}/store/regions`, {
      headers: { "x-publishable-api-key": publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = await res.json();
      const firstId = Array.isArray(data?.regions) ? data.regions[0]?.id : undefined;
      if (typeof firstId === "string" && firstId) {
        storeCache.defaultRegionId = { id: firstId, ts: Date.now() };
        return firstId;
      }
    }
  } catch {
    // Fall back to cached or empty region_id
  }
  return cached?.id || "";
}

async function fetchFromMedusa(regionId: string): Promise<unknown[]> {
  const cacheKey = regionId || "__default__";
  const existing = storeCache.inFlight.get(cacheKey);
  if (existing) return existing;

  const { medusaBase, publishableKey } = getMedusaConfig();
  const regionQuery = regionId ? `&region_id=${encodeURIComponent(regionId)}` : "";
  const url = `${medusaBase}/store/products?limit=500&fields=${encodeURIComponent(
    "*variants.calculated_price,*variants.prices,+variants.inventory_quantity,+variants.manage_inventory,+metadata"
  )}${regionQuery}`;

  const promise = (async () => {
    try {
      const res = await fetch(url, {
        headers: {
          "x-publishable-api-key": publishableKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        throw new Error(`Medusa /store/products returned ${res.status}`);
      }
      const data = await res.json();
      const products = Array.isArray(data?.products) ? data.products : [];
      if (products.length > 0) {
        if (storeCache.entries.size >= MAX_CACHE_REGIONS && !storeCache.entries.has(cacheKey)) {
          const oldestKey = storeCache.entries.keys().next().value;
          if (oldestKey !== undefined) storeCache.entries.delete(oldestKey);
        }
        storeCache.entries.set(cacheKey, { products, ts: Date.now() });
      }
      return products;
    } finally {
      storeCache.inFlight.delete(cacheKey);
    }
  })();

  storeCache.inFlight.set(cacheKey, promise);
  return promise;
}

export async function GET(req: NextRequest) {
  const rawRegionId = req.nextUrl.searchParams.get("region_id");
  const regionId =
    rawRegionId && VALID_REGION_ID_RE.test(rawRegionId)
      ? rawRegionId
      : await resolveDefaultRegionId();
  const cacheKey = regionId || "__default__";
  const cached = storeCache.entries.get(cacheKey);
  const age = cached ? Date.now() - cached.ts : Infinity;

  if (cached && age < FRESH_TTL_MS) {
    return NextResponse.json(
      { products: cached.products, cached: true },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } }
    );
  }

  if (cached && age < STALE_TTL_MS) {
    // Serve stale immediately and refresh in background
    fetchFromMedusa(regionId).catch(() => {});
    return NextResponse.json(
      { products: cached.products, cached: true, stale: true },
      { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=300" } }
    );
  }

  try {
    const products = await fetchFromMedusa(regionId);
    return NextResponse.json(
      { products, cached: false },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } }
    );
  } catch {
    if (cached) {
      return NextResponse.json({ products: cached.products, cached: true, stale: true });
    }
    return NextResponse.json({ products: [], error: "Catalog service unavailable" }, { status: 502 });
  }
}

