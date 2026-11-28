import { NextRequest, NextResponse } from "next/server";

interface QuoteRequestBody {
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    country?: string;
  };
  design?: {
    dimensions?: unknown;
    [key: string]: unknown;
  };
  notes?: string;
  [key: string]: unknown;
}

export async function POST(request: NextRequest) {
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

  const medusaUrl = (process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000").replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

  try {
    const response = await fetch(`${medusaUrl}/store/quotes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(publishableKey ? { "x-publishable-api-key": publishableKey } : {}),
      },
      body: JSON.stringify(payload),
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
