"use client";

import React, { useMemo, useState } from "react";
import { X, Send, CheckCircle2, AlertCircle, Download, Loader2, ArrowRight } from "lucide-react";
import type { ColorCluster } from "@/lib/rug-studio/kMeansClustering";
import type { ColorMapping } from "@/lib/rug-studio/colorRemapping";
import {
  type RugDimensionsSpec,
  cmToUnit,
  roundDimension,
  formatRugDimensions,
} from "@/lib/rug-studio/rugDimensions";

interface RequestQuoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  variationId: string;
  variationName: string;
  dimensions: RugDimensionsSpec;
  materialPreference: string;
  fileName: string;
  clusters: ColorCluster[];
  colorMappings: ColorMapping[];
  originalImageData: ImageData | null;
  previewImageData: ImageData | null;
}

function imageDataToCompressedDataUrl(data: ImageData | null, maxDim = 600): string | null {
  if (!data) return null;
  const src = document.createElement("canvas");
  src.width = data.width;
  src.height = data.height;
  src.getContext("2d")!.putImageData(data, 0, 0);

  const scale = Math.min(1, maxDim / Math.max(data.width, data.height));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(data.width * scale));
  out.height = Math.max(1, Math.round(data.height * scale));
  out.getContext("2d")!.drawImage(src, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.82);
}

export default function RequestQuoteModal({
  isOpen,
  onClose,
  variationId,
  variationName,
  dimensions,
  materialPreference,
  fileName,
  clusters,
  colorMappings,
  originalImageData,
  previewImageData,
}: RequestQuoteModalProps) {
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<{
    status: "idle" | "success" | "error";
    referenceId?: string;
    message?: string;
    missingIntegration?: string[];
  }>({ status: "idle" });

  const originalPreviewUrl = useMemo(
    () => (isOpen ? imageDataToCompressedDataUrl(originalImageData, 520) : null),
    [isOpen, originalImageData]
  );

  const customisedPreviewUrl = useMemo(
    () => (isOpen ? imageDataToCompressedDataUrl(previewImageData || originalImageData, 520) : null),
    [isOpen, previewImageData, originalImageData]
  );

  if (!isOpen) return null;

  const widthValue = roundDimension(cmToUnit(dimensions.widthCm, dimensions.unit), dimensions.unit);
  const lengthValue = roundDimension(cmToUnit(dimensions.lengthCm, dimensions.unit), dimensions.unit);

  const buildPayload = () => ({
    customer: {
      name: customerName.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      country: country.trim() || undefined,
    },
    design: {
      fileName,
      variationId,
      variationName,
      dimensions: {
        width: widthValue,
        length: lengthValue,
        unit: dimensions.unit,
        formatted: formatRugDimensions(dimensions),
        widthCm: dimensions.widthCm,
        lengthCm: dimensions.lengthCm,
      },
      materialPreference,
      colorMappings: colorMappings.map((m) => {
        const orig = clusters.find((c) => c.id === m.clusterId);
        return {
          clusterId: m.clusterId,
          originalHex: orig?.originalHex || "",
          targetHex: m.targetHex,
          yarnShadeId: m.yarnShade?.id || null,
          yarnShadeName: m.yarnShade?.name || null,
          yarnShadeCode: m.yarnShade?.code || null,
          yarnMaterial: m.yarnShade?.material || null,
          isSampleShade: m.yarnShade?.isSample ?? false,
        };
      }),
      originalImageDataUrl: originalPreviewUrl,
      customisedPreviewDataUrl: customisedPreviewUrl,
    },
    notes: notes.trim() || undefined,
    submittedAt: new Date().toISOString(),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !email.trim()) return;

    setSubmitting(true);
    setSubmitResult({ status: "idle" });

    try {
      const res = await fetch("/api/rug-studio/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });

      const data = await res.json();

      if (res.ok && data.submitted) {
        setSubmitResult({
          status: "success",
          referenceId: data.referenceId,
          message: data.message || "Your custom rug quote request has been received by Safina Carpets.",
        });
      } else {
        setSubmitResult({
          status: "error",
          message:
            data.message ||
            "Quote submission endpoint is not yet connected to an active backend/email service.",
          missingIntegration: data.missingIntegration,
        });
      }
    } catch (err: unknown) {
      setSubmitResult({
        status: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while attempting to submit quote request.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadQuoteJson = () => {
    const payload = buildPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `safina-quote-${variationName.toLowerCase().replace(/\s+/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#1e1e1e] border border-[#3a3a3a] rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#333] flex items-center justify-between bg-[#242424]">
          <div>
            <h2 className="text-base font-serif text-white tracking-wide">Request a Bespoke Rug Quote</h2>
            <p className="text-[11px] text-[#999] mt-0.5">
              Submit your customised rug specification for &ldquo;{variationName}&rdquo; to Safina Carpets
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-sm flex items-center justify-center text-[#888] hover:text-white hover:bg-[#333]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Left: Design Summary */}
          <div className="space-y-4">
            <div className="text-[10px] uppercase tracking-[0.15em] text-[#888]">Design Summary</div>

            {customisedPreviewUrl && (
              <div className="bg-[#161616] border border-[#333] rounded-sm p-3 flex items-center justify-center">
                <img
                  src={customisedPreviewUrl}
                  alt={variationName}
                  className="max-h-52 w-auto object-contain rounded-sm"
                />
              </div>
            )}

            <div className="bg-[#252525] border border-[#333] rounded-sm p-3 space-y-2 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[#888]">Variation:</span>
                <span className="text-white font-medium">{variationName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Rug Dimensions:</span>
                <span className="text-white font-medium">{formatRugDimensions(dimensions)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Material:</span>
                <span className="text-white">{materialPreference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#888]">Wool Shades Mapped:</span>
                <span className="text-white">{colorMappings.length} of {clusters.length}</span>
              </div>
            </div>

            {colorMappings.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[#888]">Selected Wool Yarn Shades</div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {colorMappings.map((m) => {
                    const orig = clusters.find((c) => c.id === m.clusterId);
                    return (
                      <div
                        key={m.clusterId}
                        className="flex items-center gap-2 bg-[#252525] border border-[#333] rounded-sm px-2.5 py-1.5 text-[11px]"
                      >
                        <span
                          className="w-4 h-4 rounded-sm border border-[#555] shrink-0"
                          style={{ background: orig?.originalHex || "#888" }}
                        />
                        <ArrowRight size={11} className="text-[#666] shrink-0" />
                        <span
                          className="w-4 h-4 rounded-sm border border-[#555] shrink-0"
                          style={{ background: m.targetHex }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[#eee] truncate">
                            {m.yarnShade ? m.yarnShade.name : m.targetHex.toUpperCase()}
                          </div>
                          <div className="text-[9px] font-mono text-[#999]">
                            {m.yarnShade ? `${m.yarnShade.code} · ${m.yarnShade.material}` : "Non-standard HEX"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: Customer Form & Submission Status */}
          <div className="space-y-4">
            {submitResult.status === "success" ? (
              <div className="bg-emerald-950/40 border border-emerald-700/50 rounded-md p-5 space-y-3">
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 size={20} />
                  <h3 className="text-sm font-serif text-white">Quote Request Submitted</h3>
                </div>
                <p className="text-[12px] text-emerald-100/90 leading-relaxed">{submitResult.message}</p>
                {submitResult.referenceId && (
                  <div className="bg-black/30 border border-emerald-800/60 rounded-sm px-3 py-2 text-[11px]">
                    <span className="text-[#999]">Reference ID: </span>
                    <span className="font-mono text-white font-semibold">{submitResult.referenceId}</span>
                  </div>
                )}
                <button
                  onClick={onClose}
                  className="w-full py-2 bg-[#7A0C13] text-white text-[11px] uppercase tracking-wider rounded-sm hover:bg-[#8f0e16]"
                >
                  Return to Studio
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="text-[10px] uppercase tracking-[0.15em] text-[#888]">Customer Information</div>

                <div>
                  <label className="block text-[10px] text-[#aaa] uppercase mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full bg-[#2a2a2a] border border-[#444] rounded-sm px-3 py-2 text-[12px] text-white focus:outline-none focus:border-[#7A0C13]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-[#aaa] uppercase mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-[#2a2a2a] border border-[#444] rounded-sm px-3 py-2 text-[12px] text-white focus:outline-none focus:border-[#7A0C13]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] text-[#aaa] uppercase mb-1">Phone (Optional)</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 000 0000"
                      className="w-full bg-[#2a2a2a] border border-[#444] rounded-sm px-3 py-2 text-[12px] text-white focus:outline-none focus:border-[#7A0C13]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#aaa] uppercase mb-1">Country (Optional)</label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="United States"
                      className="w-full bg-[#2a2a2a] border border-[#444] rounded-sm px-3 py-2 text-[12px] text-white focus:outline-none focus:border-[#7A0C13]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-[#aaa] uppercase mb-1">Project Notes (Optional)</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Pile height, fringe preference, room placement, or delivery timeline…"
                    className="w-full bg-[#2a2a2a] border border-[#444] rounded-sm px-3 py-2 text-[12px] text-white focus:outline-none focus:border-[#7A0C13]"
                  />
                </div>

                {submitResult.status === "error" && (
                  <div className="bg-red-950/40 border border-red-700/60 rounded-sm p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                      <div className="text-[11px] text-red-200 leading-relaxed">
                        <div className="font-semibold text-white mb-0.5">Quote Not Submitted</div>
                        {submitResult.message}
                      </div>
                    </div>
                    {submitResult.missingIntegration && submitResult.missingIntegration.length > 0 && (
                      <ul className="list-disc pl-5 text-[10px] text-red-200/80 space-y-0.5">
                        {submitResult.missingIntegration.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadQuoteJson}
                      className="w-full py-1.5 bg-[#333] hover:bg-[#444] text-[10px] uppercase tracking-wider text-white rounded-sm flex items-center justify-center gap-1.5"
                    >
                      <Download size={12} /> Download Quote Specification (JSON)
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#7A0C13] hover:bg-[#8f0e16] disabled:opacity-60 text-white text-[11px] uppercase tracking-[0.15em] rounded-sm flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Submitting…
                    </>
                  ) : (
                    <>
                      <Send size={13} /> Submit Quote Request
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

