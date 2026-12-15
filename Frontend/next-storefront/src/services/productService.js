import { medusaClient } from "../lib/medusa";

const DEFAULT_REGION_ID = "";

function resolveOriginalPrice(variants = []) {
  const defaultVariant = variants[0] || {};
  if (defaultVariant.calculated_price && typeof defaultVariant.calculated_price === "object") {
    const orig = Number(defaultVariant.calculated_price.original_amount) || 0;
    const calc = Number(defaultVariant.calculated_price.calculated_amount) || 0;
    if (orig > calc && calc > 0) return orig;
  }
  if (typeof defaultVariant.original_price === "number" && defaultVariant.original_price > 0) {
    return defaultVariant.original_price;
  }
  return 0;
}

function resolveBasePrice(variants = []) {
  const defaultVariant = variants[0] || {};
  let rawPrice = 0;

  if (defaultVariant.calculated_price && typeof defaultVariant.calculated_price === "object") {
    rawPrice = defaultVariant.calculated_price.calculated_amount || 0;
  } else if (typeof defaultVariant.calculated_price === "number") {
    rawPrice = defaultVariant.calculated_price;
  } else if (defaultVariant.prices && defaultVariant.prices.length > 0) {
    const inrPrice = defaultVariant.prices.find((p) => p.currency_code === "inr");
    const fallback =
      defaultVariant.prices.find((p) => p.currency_code === "usd") || defaultVariant.prices[0];
    rawPrice = (inrPrice || fallback)?.amount || 0;
  }

  return Number(rawPrice) || 0;
}

function normalizeColors(metadata, product) {
  const raw = metadata?.colors || metadata?.color || product?.color;
  if (Array.isArray(raw)) return raw.filter(Boolean);
  if (typeof raw === "string") {
    return raw
      .split(/[,/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Fetches products from Medusa and maps them cleanly for storefront consumption.
 */
const PRODUCT_CACHE_TTL_MS = 60_000;
const productsCache = new Map();
const productsInFlight = new Map();
let collectionsCache = null;
let collectionsInFlight = null;
let categoriesCache = null;
let categoriesInFlight = null;

export const fetchProducts = async (regionId = DEFAULT_REGION_ID) => {
  const activeRegionId = regionId || "default";
  const cached = productsCache.get(activeRegionId);
  if (cached && Date.now() - cached.ts < PRODUCT_CACHE_TTL_MS) {
    return cached.data;
  }
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`safina_products_v2_${activeRegionId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.data?.length > 0 && Date.now() - parsed.ts < 120_000) {
          productsCache.set(activeRegionId, { data: parsed.data, ts: parsed.ts });
          return parsed.data;
        }
      }
    } catch {
      // Ignore sessionStorage read errors
    }
  }
  if (productsInFlight.has(activeRegionId)) {
    return productsInFlight.get(activeRegionId);
  }
  const promise = _fetchProductsRaw(activeRegionId)
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        const ts = Date.now();
        productsCache.set(activeRegionId, { data, ts });
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(`safina_products_v2_${activeRegionId}`, JSON.stringify({ data, ts }));
          } catch {
            // Ignore quota errors
          }
        }
      }
      return data;
    })
    .finally(() => {
      productsInFlight.delete(activeRegionId);
    });
  productsInFlight.set(activeRegionId, promise);
  return promise;
};

const _fetchProductsRaw = async (regionId = DEFAULT_REGION_ID) => {
  try {
    const activeRegionId = regionId === "default" ? "" : regionId || "";
    let products = null;

    if (typeof window !== "undefined") {
      try {
        const query = activeRegionId ? `?region_id=${encodeURIComponent(activeRegionId)}` : "";
        const apiRes = await fetch(
          `/api/store/products${query}`,
          { signal: AbortSignal.timeout(25000) }
        );
        if (apiRes.ok) {
          const json = await apiRes.json();
          if (Array.isArray(json?.products) && json.products.length > 0) {
            products = json.products;
          }
        }
      } catch {
        // Fallback to direct Medusa client below
      }
    }

    if (!products) {
      let resolvedRegion = activeRegionId;
      if (!resolvedRegion) {
        try {
          const regRes = await medusaClient.regions.list();
          resolvedRegion = regRes?.regions?.[0]?.id || "";
        } catch {
          // Ignore region lookup error
        }
      }
      const listParams = {
        limit: 500,
        fields: "*variants.calculated_price,*variants.prices,+variants.inventory_quantity,+variants.manage_inventory,+metadata",
        ...(resolvedRegion ? { region_id: resolvedRegion } : {}),
      };
      const res = await medusaClient.products.list(listParams);
      products = res.products;
    }

    return (products || []).map((product) => {
      const defaultVariant = product.variants?.[0] || {};
      const metadata = product.metadata || {};
      const sizeOption = product.options?.find((o) => o.title.toLowerCase() === "size");
      const materialOption = product.options?.find((o) => o.title.toLowerCase() === "material");

      const basePriceInRupees = resolveBasePrice(product.variants);
      const originalBaseInRupees = resolveOriginalPrice(product.variants);
      const priceWithTax = basePriceInRupees > 0 ? Math.round(basePriceInRupees * 1.05) : 0;
      const originalPriceWithTax =
        originalBaseInRupees > basePriceInRupees && basePriceInRupees > 0
          ? Math.round(originalBaseInRupees * 1.05)
          : 0;
      const discountPercent =
        originalPriceWithTax > priceWithTax && priceWithTax > 0
          ? Math.round(((originalPriceWithTax - priceWithTax) / originalPriceWithTax) * 100)
          : 0;
      const colors = normalizeColors(metadata, product);
      const rooms = Array.isArray(metadata.rooms)
        ? metadata.rooms
        : typeof metadata.rooms === "string"
        ? metadata.rooms.split(/[,/]+/).map((s) => s.trim()).filter(Boolean)
        : [];

      const resolvedSize =
        metadata.size ||
        sizeOption?.values?.[0]?.value ||
        (defaultVariant.title && defaultVariant.title !== "Default Variant"
          ? defaultVariant.title
          : "Standard");

      return {
        _id: product.id,
        id: product.id,
        name: product.title,
        description: product.description,
        imageUrl:
          product.thumbnail ||
          (product.images && product.images.length > 0
            ? product.images[0].url
            : "https://placehold.co/400x400/f8f8f8/333333?text=No+Image"),
        category: product.collection?.title || product.type?.value || "Heritage Rugs",
        material: metadata.material || materialOption?.values?.[0]?.value || "Natural Wool",
        technique: metadata.technique || "Hand-Knotted",
        shape: metadata.shape || "Rectangle",
        pattern: metadata.pattern || "Traditional",
        color: colors[0] || "Multi",
        colors,
        rooms,
        size: resolvedSize,
        price: priceWithTax,
        originalPrice: originalPriceWithTax,
        discountPercent,
        basePrice: basePriceInRupees,
        createdAt: product.created_at,
        variant_id: defaultVariant.id,
        variants: product.variants || [],
        isSoldOut:
          Array.isArray(product.variants) &&
          product.variants.length > 0 &&
          product.variants.every(
            (v) =>
              v.manage_inventory &&
              typeof v.inventory_quantity === "number" &&
              v.inventory_quantity <= 0
          ),
        metadata,
      };
    });
  } catch (error) {
    console.error("Error fetching products from Medusa:", error);
    return [];
  }
};

let resolvedDefaultRegionId = "";
let regionLookupInFlight = null;

async function resolveDefaultRegionId(baseUrl, pubKey) {
  if (resolvedDefaultRegionId) return resolvedDefaultRegionId;
  if (typeof window !== "undefined") {
    try {
      const cached = sessionStorage.getItem("medusa_default_region_id");
      if (cached) {
        resolvedDefaultRegionId = cached;
        return cached;
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (regionLookupInFlight) return regionLookupInFlight;

  regionLookupInFlight = (async () => {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/store/regions`, {
        headers: pubKey ? { "x-publishable-api-key": pubKey } : {},
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        const firstId = data?.regions?.[0]?.id;
        if (typeof firstId === "string" && firstId) {
          resolvedDefaultRegionId = firstId;
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem("medusa_default_region_id", firstId);
            } catch {
              // Ignore storage errors
            }
          }
          return firstId;
        }
      }
    } catch {
      // Fallback to omitting region_id
    } finally {
      regionLookupInFlight = null;
    }
    return "";
  })();
  return regionLookupInFlight;
}

export const fetchProductById = async (id, regionId = DEFAULT_REGION_ID) => {
  try {
    const baseUrl =
      (typeof window === "undefined"
        ? process.env.MEDUSA_BACKEND_URL || process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
        : process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL) || "http://localhost:9000";
    const pubKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";
    const activeRegionId = regionId || (await resolveDefaultRegionId(baseUrl, pubKey));

    const regionParam = activeRegionId ? `region_id=${encodeURIComponent(activeRegionId)}&` : "";
    const url = `${baseUrl.replace(/\/$/, "")}/store/products/${encodeURIComponent(
      id
    )}?${regionParam}fields=${encodeURIComponent(
      "*variants.calculated_price,*variants.prices,+variants.inventory_quantity,+variants.manage_inventory"
    )}`;

    const res = await fetch(url, {
      headers: {
        "x-publishable-api-key": pubKey,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`Medusa /store/products/${id} returned ${res.status}`);
    }

    const { product } = await res.json();

    const metadata = product.metadata || {};
    const basePriceInRupees = resolveBasePrice(product.variants);
    const originalBaseInRupees = resolveOriginalPrice(product.variants);
    const priceWithTax = basePriceInRupees > 0 ? Math.round(basePriceInRupees * 1.05) : 0;
    const originalPriceWithTax =
      originalBaseInRupees > basePriceInRupees && basePriceInRupees > 0
        ? Math.round(originalBaseInRupees * 1.05)
        : 0;
    const discountPercent =
      originalPriceWithTax > priceWithTax && priceWithTax > 0
        ? Math.round(((originalPriceWithTax - priceWithTax) / originalPriceWithTax) * 100)
        : 0;

    const sizeOption = product.options?.find((o) => o.title.toLowerCase() === "size");
    const materialOption = product.options?.find((o) => o.title.toLowerCase() === "material");
    const sizeOptions =
      sizeOption?.values?.map((v) => v.value).filter(Boolean) ||
      product.variants?.map((v) => v.title).filter((t) => t && t !== "Default Variant") ||
      [];
    const colorsMeta = normalizeColors(metadata, product);

    return {
      id: product.id,
      _id: product.id,
      name: product.title,
      price: priceWithTax,
      originalPrice: originalPriceWithTax,
      discountPercent,
      basePrice: basePriceInRupees,
      image: product.thumbnail,
      imageUrl:
        product.thumbnail ||
        (product.images && product.images.length > 0 ? product.images[0].url : ""),
      images: product.images ? product.images.map((img) => img.url) : [],
      category: product.collection?.title || product.type?.value || "Heritage Rugs",
      material: metadata.material || materialOption?.values?.[0]?.value || "100% Natural Wool",
      technique: metadata.technique || "Hand-Knotted",
      shape: metadata.shape || "Rectangle",
      pattern: metadata.pattern || "Traditional",
      size: sizeOptions[0] || metadata.size || "Standard",
      color: colorsMeta[0] || "Multi",
      colors: colorsMeta,
      rooms: Array.isArray(metadata.rooms) ? metadata.rooms : [],
      description: product.description,
      options: product.options || [],
      variants: product.variants || [],
      metadata,
      specifications: {
        sizeOptions: sizeOptions.length > 0 ? sizeOptions : ["Standard"],
        colorOptions: colorsMeta.length > 0 ? colorsMeta : ["Original"],
      },
    };
  } catch (error) {
    console.error("Error fetching product from Medusa:", error);
    throw error;
  }
};

export const fetchCollections = async () => {
  if (collectionsCache && Date.now() - collectionsCache.ts < PRODUCT_CACHE_TTL_MS) {
    return collectionsCache.data;
  }
  if (collectionsInFlight) return collectionsInFlight;

  collectionsInFlight = (async () => {
    try {
      const { collections } = await medusaClient.collections.list({ limit: 100 });
      if (Array.isArray(collections) && collections.length > 0) {
        collectionsCache = { data: collections, ts: Date.now() };
      }
      return collections;
    } catch (error) {
      console.error("Error fetching collections:", error);
      return [];
    } finally {
      collectionsInFlight = null;
    }
  })();
  return collectionsInFlight;
};

export const fetchProductCategories = async () => {
  if (categoriesCache && Date.now() - categoriesCache.ts < PRODUCT_CACHE_TTL_MS) {
    return categoriesCache.data;
  }
  if (categoriesInFlight) return categoriesInFlight;

  categoriesInFlight = (async () => {
    try {
      const { product_categories } = await medusaClient.productCategories.list({ limit: 100 });
      if (Array.isArray(product_categories) && product_categories.length > 0) {
        categoriesCache = { data: product_categories, ts: Date.now() };
      }
      return product_categories;
    } catch (error) {
      console.error("Error fetching categories:", error);
      return [];
    } finally {
      categoriesInFlight = null;
    }
  })();
  return categoriesInFlight;
};
