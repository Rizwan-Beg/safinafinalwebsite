import { NextRequest, NextResponse } from "next/server";

const FRESH_TTL_MS = 10 * 1000;
const STALE_TTL_MS = 60 * 1000;

interface CacheEntry {
  products: unknown[];
  ts: number;
}

interface GlobalStoreCache {
  entries: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<unknown[]>>;
}

const g = globalThis as unknown as { __safinaProductsApiCache?: GlobalStoreCache };
if (!g.__safinaProductsApiCache) {
  g.__safinaProductsApiCache = {
    entries: new Map(),
    inFlight: new Map(),
  };
}
const storeCache = g.__safinaProductsApiCache;

async function fetchFromMedusa(regionId: string): Promise<unknown[]> {
  const existing = storeCache.inFlight.get(regionId);
  if (existing) return existing;

  const medusaBase =
    process.env.MEDUSA_BACKEND_URL ||
    process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
    "http://127.0.0.1:9000";
  const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

  const url = `${medusaBase.replace(/\/$/, "")}/store/products?limit=500&fields=${encodeURIComponent(
    "*variants.calculated_price,*variants.prices,+variants.inventory_quantity,+variants.manage_inventory,+metadata"
  )}&region_id=${encodeURIComponent(regionId)}`;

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
        storeCache.entries.set(regionId, { products, ts: Date.now() });
      }
      return products;
    } finally {
      storeCache.inFlight.delete(regionId);
    }
  })();

  storeCache.inFlight.set(regionId, promise);
  return promise;
}

export async function GET(req: NextRequest) {
  const regionId =
    req.nextUrl.searchParams.get("region_id") || "reg_01KRQKQ7G3BFCGV3NT7HT91ZJA";
  const cached = storeCache.entries.get(regionId);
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
  } catch (err: unknown) {
    if (cached) {
      return NextResponse.json({ products: cached.products, cached: true, stale: true });
    }
    const message = err instanceof Error ? err.message : "Failed to fetch products";
    return NextResponse.json({ products: [], error: message }, { status: 502 });
  }
}

