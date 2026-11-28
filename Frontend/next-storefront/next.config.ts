import type { NextConfig } from "next";

const configuredVisdeckOrigins = (process.env.VISDECK_ORIGINS ?? "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3005,http://127.0.0.1:3005")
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
];

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.45", "192.168.1.100", "localhost", "127.0.0.1"],
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '9000',
        pathname: '/**',
      },
      {
        protocol: 'http',
        hostname: '192.168.1.100',
        port: '9000',
        pathname: '/**',
      },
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
