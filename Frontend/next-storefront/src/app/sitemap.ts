import type { MetadataRoute } from "next";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();

  const staticRoutes = [
    { url: `${baseUrl}/`, priority: 1.0, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/catalog`, priority: 0.9, changeFrequency: "daily" as const },
    { url: `${baseUrl}/shop`, priority: 0.85, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/rug-studio`, priority: 0.9, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/visualizer`, priority: 0.9, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/about`, priority: 0.7, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/manufacturing`, priority: 0.7, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/services`, priority: 0.7, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/guide`, priority: 0.7, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/blogs`, priority: 0.75, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/faqs`, priority: 0.65, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/appointment`, priority: 0.8, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/contact`, priority: 0.75, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/shipping-policy`, priority: 0.4, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/return-refund-policy`, priority: 0.4, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/privacy-policy`, priority: 0.4, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/terms-conditions`, priority: 0.4, changeFrequency: "yearly" as const },
  ].map((entry) => ({
    ...entry,
    lastModified: now,
  }));

  let productRoutes: MetadataRoute.Sitemap = [];
  try {
    const medusaUrl = (process.env.MEDUSA_BACKEND_URL || process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000").replace(/\/$/, "");
    const pubKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";
    const res = await fetch(`${medusaUrl}/store/products?limit=100`, {
      headers: pubKey ? { "x-publishable-api-key": pubKey } : {},
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      const data = await res.json();
      productRoutes = (data.products || []).map((p: { id: string; updated_at?: string }) => ({
        url: `${baseUrl}/purchase/${p.id}`,
        lastModified: p.updated_at ? new Date(p.updated_at) : now,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      }));
    }
  } catch {
    // Medusa unavailable during build; return static sitemap entries
  }

  return [...staticRoutes, ...productRoutes];
}

