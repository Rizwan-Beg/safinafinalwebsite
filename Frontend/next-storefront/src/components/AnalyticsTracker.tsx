"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

function getSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  let sid = localStorage.getItem("safina_session_id");
  if (!sid) {
    sid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("safina_session_id", sid);
  }
  return sid;
}

export function trackStorefrontEvent(
  event_type: "page_view" | "product_view" | "add_to_cart" | "checkout_start" | "search" | "visualizer_use",
  extra?: {
    path?: string;
    product_id?: string;
    product_title?: string;
    search_query?: string;
    metadata?: Record<string, unknown>;
  }
) {
  if (typeof window === "undefined") return;
  const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
  const pubKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

  fetch(`${medusaUrl}/store/analytics/track`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-publishable-api-key": pubKey,
    },
    body: JSON.stringify({
      event_type,
      session_id: getSessionId(),
      path: extra?.path || window.location.pathname,
      ...extra,
    }),
    keepalive: true,
  }).catch(() => {});
}

export default function AnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    trackStorefrontEvent("page_view", { path: pathname });
    if (pathname.startsWith("/checkout")) {
      trackStorefrontEvent("checkout_start", { path: pathname });
    }
    if (pathname.startsWith("/visualizer")) {
      trackStorefrontEvent("visualizer_use", { path: pathname });
    }
  }, [pathname]);

  return null;
}

