import { NextRequest, NextResponse } from "next/server";

interface QuoteRequestBody {
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    country?: string;
  };
  design?: {
    fileName?: string;
    variationId?: string;
    variationName?: string;
    dimensions?: unknown;
    materialPreference?: string;
    colorMappings?: unknown[];
  };
  notes?: string;
}

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 10;
const quoteRateBuckets = new Map<string, number[]>();

function isQuoteRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (quoteRateBuckets.get(ip) || []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX) {
    quoteRateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  quoteRateBuckets.set(ip, recent);
  if (quoteRateBuckets.size > 1000) {
    for (const [k, v] of quoteRateBuckets) {
      if (v.every((ts) => ts <= cutoff)) quoteRateBuckets.delete(k);
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  if (isQuoteRateLimited(clientIp)) {
    return NextResponse.json(
      { submitted: false, message: "Too many quote requests. Please wait a few minutes." },
      { status: 429 }
    );
  }

  let payload: QuoteRequestBody;
  try {
    payload = (await request.json()) as QuoteRequestBody;
  } catch {
    return NextResponse.json(
      { submitted: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const name = payload?.customer?.name?.trim() || "";
  const email = payload?.customer?.email?.trim() || "";
  if (!name || !email || !payload?.design?.dimensions) {
    return NextResponse.json(
      {
        submitted: false,
        message: "Customer name, email, and rug dimensions are required.",
      },
      { status: 400 }
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      {
        submitted: false,
        message: "Please enter a valid email address.",
      },
      { status: 400 }
    );
  }

  // Forward only allowlisted fields
  const sanitizedPayload = {
    customer: {
      name: name.slice(0, 120),
      email: email.slice(0, 160),
      phone: typeof payload.customer?.phone === "string" ? payload.customer.phone.trim().slice(0, 32) : undefined,
      country: typeof payload.customer?.country === "string" ? payload.customer.country.trim().slice(0, 80) : undefined,
    },
    design: {
      fileName: typeof payload.design?.fileName === "string" ? payload.design.fileName.slice(0, 200) : undefined,
      variationId: typeof payload.design?.variationId === "string" ? payload.design.variationId.slice(0, 64) : undefined,
      variationName: typeof payload.design?.variationName === "string" ? payload.design.variationName.slice(0, 120) : "Custom Design",
      dimensions: payload.design.dimensions,
      materialPreference: typeof payload.design?.materialPreference === "string" ? payload.design.materialPreference.slice(0, 120) : undefined,
      colorMappings: Array.isArray(payload.design?.colorMappings) ? payload.design.colorMappings.slice(0, 30) : [],
    },
    notes: typeof payload.notes === "string" ? payload.notes.trim().slice(0, 1000) : undefined,
  };

  const medusaUrl = (
    process.env.MEDUSA_BACKEND_URL ||
    process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
    "http://localhost:9000"
  ).replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

  try {
    const response = await fetch(`${medusaUrl}/store/quotes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(publishableKey ? { "x-publishable-api-key": publishableKey } : {}),
      },
      body: JSON.stringify(sanitizedPayload),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json().catch(() => null);

    if (response.ok && data?.submitted) {
      return NextResponse.json({
        submitted: true,
        referenceId: data.referenceId,
        message: data.message,
      });
    }

    return NextResponse.json(
      {
        submitted: false,
        message: data?.message || "Unable to submit quote request right now. Please try again shortly.",
      },
      { status: response.status >= 400 ? response.status : 503 }
    );
  } catch {
    return NextResponse.json(
      {
        submitted: false,
        message: "Unable to connect to our quote service right now. Please try again or reach out via Live Support.",
      },
      { status: 503 }
    );
  }
}
