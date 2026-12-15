import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const defaultVisdeckOrigins = isProd
  ? ""
  : "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3005,http://127.0.0.1:3005";

const configuredVisdeckOrigins = (process.env.VISDECK_ORIGINS ?? defaultVisdeckOrigins)
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter((origin) => {
    try {
      const url = new URL(origin);
      return (url.protocol === "http:" || url.protocol === "https:") && url.origin === origin;
    } catch {
      return false;
    }
  });

const sharedSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL;
let dynamicMedusaPattern: { protocol: "http" | "https"; hostname: string; port?: string; pathname: string } | null = null;
if (medusaUrl) {
  try {
    const parsed = new URL(medusaUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      dynamicMedusaPattern = {
        protocol: parsed.protocol.replace(":", "") as "http" | "https",
        hostname: parsed.hostname,
        ...(parsed.port ? { port: parsed.port } : {}),
        pathname: "/**",
      };
    }
  } catch {
    // Ignore malformed URL
  }
}

const nextConfig: NextConfig = {
  ...(process.env.NEXT_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '9000',
        pathname: '/**',
      },
      ...(dynamicMedusaPattern ? [dynamicMedusaPattern] : []),
      {
        protocol: 'https',
        hostname: 'placehold.co',
      },
      {
        protocol: 'https',
        hostname: 'medusa-public-images.s3.eu-west-1.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'i.etsystatic.com',
      }
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          ...sharedSecurityHeaders,
          // CSP frame-ancestors supersedes X-Frame-Options and protects all
          // storefront routes from framing unless a more specific rule follows.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        // The Visdeck marketing app can host the real room editor without
        // changing the editor's same-origin canvas/API behavior.
        source: '/visualizer/:path*',
        headers: [
          ...sharedSecurityHeaders,
          { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${configuredVisdeckOrigins.join(" ")}` },
        ],
      },
    ];
  },
};

export default nextConfig;
