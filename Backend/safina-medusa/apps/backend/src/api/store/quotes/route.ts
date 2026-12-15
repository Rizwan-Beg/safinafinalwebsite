import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import crypto from "crypto";
import { LEAD_MODULE } from "../../../modules/lead";

interface QuotePayload {
  customer: {
    name: string;
    email: string;
    phone?: string;
    country?: string;
  };
  design: {
    fileName?: string;
    variationId?: string;
    variationName: string;
    dimensions: {
      width: number;
      length: number;
      unit: string;
      formatted: string;
    };
    materialPreference?: string;
    colorMappings?: Array<{
      clusterId: number;
      originalHex: string;
      targetHex: string;
      yarnShadeId?: string | null;
      yarnShadeName?: string | null;
      yarnShadeCode?: string | null;
      yarnMaterial?: string | null;
      isSampleShade?: boolean;
    }>;
  };
  notes?: string;
}

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const body = req.body as QuotePayload;

  if (!body?.customer?.name?.trim() || !body?.customer?.email?.trim() || !body?.design?.dimensions) {
    res.status(400).json({
      submitted: false,
      message: "Missing required customer name, email, or rug dimensions.",
    });
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customer.email.trim())) {
    res.status(400).json({
      submitted: false,
      message: "Please provide a valid email address.",
    });
    return;
  }

  const referenceId = `SQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  // Persist quote request in PostgreSQL
  try {
    const leadService = req.scope.resolve(LEAD_MODULE) as any;
    await leadService.createLeadSubmissions({
      type: "quote",
      status: "New",
      name: body.customer.name.trim(),
      email: body.customer.email.trim(),
      phone: body.customer.phone?.trim() || null,
      subject: `Rug Studio Quote ${referenceId} — ${body.design.variationName || "Custom Design"}`,
      message: body.notes || null,
      payload: {
        referenceId,
        country: body.customer.country || null,
        design: body.design,
      },
    });
  } catch (e) {
    console.error("Failed to persist quote submission:", e);
  }

  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "info@safinacarpets.com";
  const senderName = process.env.BREVO_SENDER_NAME || "Safina Carpets";
  const quoteRecipient = process.env.QUOTE_RECIPIENT_EMAIL || senderEmail;

  if (!brevoApiKey || brevoApiKey === "ENTER_YOUR_KEY_HERE") {
    res.json({
      submitted: true,
      referenceId,
      message: "Your bespoke rug quote request has been saved to Safina Carpets.",
    });
    return;
  }
  const mappingsRows = (body.design.colorMappings || [])
    .slice(0, 30)
    .map(
      (m) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;font-family:monospace;">${escapeHtml(m.originalHex || "-")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;">${escapeHtml(m.yarnShadeName || m.targetHex || "-")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;font-family:monospace;">${escapeHtml(m.yarnShadeCode || "-")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;">${escapeHtml(m.yarnMaterial || "-")}</td>
      </tr>`
    )
    .join("");

  const htmlContent = `
    <div style="font-family:Georgia,serif;max-width:640px;margin:0 auto;border:1px solid #8b6d4b;padding:32px;color:#1a1a1a;background:#fff;">
      <h1 style="color:#7A0C13;margin:0 0 4px 0;font-size:24px;">Safina Rug Studio — Bespoke Quote Request</h1>
      <p style="margin:0 0 20px 0;color:#666;font-size:13px;">Reference: <strong>${escapeHtml(referenceId)}</strong></p>

      <h3 style="font-size:14px;text-transform:uppercase;letter-spacing:1px;color:#7A0C13;border-bottom:1px solid #eee;padding-bottom:6px;">Customer</h3>
      <p style="font-size:14px;line-height:1.6;">
        <strong>Name:</strong> ${escapeHtml(body.customer.name)}<br/>
        <strong>Email:</strong> ${escapeHtml(body.customer.email)}<br/>
        ${body.customer.phone ? `<strong>Phone:</strong> ${escapeHtml(body.customer.phone)}<br/>` : ""}
        ${body.customer.country ? `<strong>Country:</strong> ${escapeHtml(body.customer.country)}<br/>` : ""}
        ${body.notes ? `<strong>Notes:</strong> ${escapeHtml(body.notes)}<br/>` : ""}
      </p>

      <h3 style="font-size:14px;text-transform:uppercase;letter-spacing:1px;color:#7A0C13;border-bottom:1px solid #eee;padding-bottom:6px;">Rug Specifications</h3>
      <p style="font-size:14px;line-height:1.6;">
        <strong>Variation:</strong> ${escapeHtml(body.design.variationName)}<br/>
        <strong>Dimensions:</strong> ${escapeHtml(body.design.dimensions.formatted)}<br/>
        <strong>Material:</strong> ${escapeHtml(body.design.materialPreference || "Not specified")}<br/>
        <strong>Source File:</strong> ${escapeHtml(body.design.fileName || "Uploaded rug")}
      </p>

      ${
        mappingsRows
          ? `<h3 style="font-size:14px;text-transform:uppercase;letter-spacing:1px;color:#7A0C13;border-bottom:1px solid #eee;padding-bottom:6px;">Wool Yarn Colour Mappings</h3>
             <table style="width:100%;border-collapse:collapse;font-size:12px;">
               <thead>
                 <tr style="background:#f9f6f2;text-align:left;">
                   <th style="padding:6px 8px;">Original</th>
                   <th style="padding:6px 8px;">Selected Shade</th>
                   <th style="padding:6px 8px;">Code</th>
                   <th style="padding:6px 8px;">Material</th>
                 </tr>
               </thead>
               <tbody>${mappingsRows}</tbody>
             </table>`
          : ""
      }
    </div>
  `;

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": brevoApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: quoteRecipient, name: "Safina Carpets Studio" }],
        replyTo: { email: body.customer.email.trim(), name: body.customer.name.trim() },
        subject: `[Rug Studio Quote ${referenceId}] ${String(body.design.variationName || "Custom Design").slice(0, 80)}`,
        htmlContent,
      }),
    });

    if (!response.ok) {
      res.status(502).json({
        submitted: false,
        message: "Email dispatch failed. Please try again shortly.",
      });
      return;
    }

    res.json({
      submitted: true,
      referenceId,
      message: "Your bespoke rug quote request has been sent to Safina Carpets.",
    });
  } catch {
    res.status(502).json({
      submitted: false,
      message: "Failed to dispatch quote request.",
    });
  }
};
