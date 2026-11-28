"use client";

import React, { useMemo, useState } from "react";
import { X, ArrowRight, Check } from "lucide-react";
import type { RugVariation } from "@/lib/rug-studio/rugStudioStore";
import type { ColorCluster } from "@/lib/rug-studio/kMeansClustering";
import { applyColorRemapping, type RemapOptions } from "@/lib/rug-studio/colorRemapping";
import { formatRugDimensions } from "@/lib/rug-studio/rugDimensions";

interface VariationComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  variations: RugVariation[];
  activeVariationId: string;
  originalImageData: ImageData | null;
  clusters: ColorCluster[];
  assignments: Int32Array | null;
  rugMask: Uint8Array | null;
  fringeMask: Uint8Array | null;
  remapOptions: RemapOptions;
  onSelectVariation: (id: string) => void;
}

function renderVariationDataUrl(
  variation: RugVariation | "original",
  originalImageData: ImageData,
  clusters: ColorCluster[],
  assignments: Int32Array,
  rugMask: Uint8Array | null,
  fringeMask: Uint8Array | null,
  remapOptions: RemapOptions
): string {
  const w = originalImageData.width;
  const h = originalImageData.height;

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext("2d")!;

  if (variation === "original" || (variation.colorMappings.length === 0 && !variation.fringeConfig.enabled)) {
    srcCtx.putImageData(originalImageData, 0, 0);
  } else {
    const out = applyColorRemapping(
      originalImageData.data,
      w,
      h,
      clusters,
      assignments,
      variation.colorMappings,
      variation.maskOverrides.size > 0 ? variation.maskOverrides : null,
      remapOptions,
      variation.fringeConfig,
      rugMask,
      fringeMask
    );
    srcCtx.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), 0, 0);
  }

  // Downscale for fast thumbnail display
  const maxThumb = 420;
  const scale = Math.min(1, maxThumb / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));

  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  thumbCanvas.getContext("2d")!.drawImage(srcCanvas, 0, 0, tw, th);
  return thumbCanvas.toDataURL("image/jpeg", 0.85);
}

export default function VariationComparisonModal({
  isOpen,
  onClose,
  variations,
  activeVariationId,
  originalImageData,
  clusters,
  assignments,
  rugMask,
  fringeMask,
  remapOptions,
  onSelectVariation,
}: VariationComparisonModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const effectiveSelectedIds = useMemo(() => {
    const valid = selectedIds.filter(
      (id) => id === "original" || variations.some((v) => v.id === id)
    );
    if (valid.length >= 2) return valid;
    if (variations.length >= 2) return [variations[0].id, variations[1].id];
    if (variations.length === 1) return ["original", variations[0].id];
    return [];
  }, [selectedIds, variations]);

  const previews = useMemo(() => {
    if (!isOpen || !originalImageData || !assignments) return new Map<string, string>();
    const map = new Map<string, string>();
    for (const id of effectiveSelectedIds) {
      if (id === "original") {
        map.set("original", renderVariationDataUrl("original", originalImageData, clusters, assignments, rugMask, fringeMask, remapOptions));
      } else {
        const v = variations.find((item) => item.id === id);
        if (v) {
          map.set(v.id, renderVariationDataUrl(v, originalImageData, clusters, assignments, rugMask, fringeMask, remapOptions));
        }
      }
    }
    return map;
  }, [isOpen, effectiveSelectedIds, variations, originalImageData, clusters, assignments, rugMask, fringeMask, remapOptions]);

  if (!isOpen) return null;

  const toggleOption = (id: string) => {
    setSelectedIds((prev) => {
      const base =
        prev.filter((x) => x === "original" || variations.some((v) => v.id === x)).length >= 2
          ? prev
          : effectiveSelectedIds;
      if (base.includes(id)) {
        return base.length > 2 ? base.filter((x) => x !== id) : base;
      }
      if (base.length >= 3) {
        return [...base.slice(1), id];
      }
      return [...base, id];
    });
  };

  return (
    <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-[#1e1e1e] border border-[#3a3a3a] rounded-lg w-full max-w-6xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#333] flex items-center justify-between bg-[#242424]">
          <div>
            <h2 className="text-base font-serif text-white tracking-wide">Compare Design Variations</h2>
            <p className="text-[11px] text-[#999] mt-0.5">
              Select 2 or 3 designs to compare colour mappings, wool shades, and rug dimensions side-by-side
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-sm flex items-center justify-center text-[#888] hover:text-white hover:bg-[#333]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Selector Chips */}
        <div className="px-5 py-2.5 border-b border-[#333] bg-[#222] flex flex-wrap items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-[#888] mr-1">Include:</span>
          <button
            onClick={() => toggleOption("original")}
            className={`px-2.5 py-1 rounded-sm text-[11px] border transition-colors ${
              effectiveSelectedIds.includes("original")
                ? "bg-[#7A0C13]/20 border-[#7A0C13] text-white"
                : "bg-[#2a2a2a] border-[#3a3a3a] text-[#aaa] hover:text-white"
            }`}
          >
            Original Design
          </button>
          {variations.map((v) => {
            const active = effectiveSelectedIds.includes(v.id);
            return (
              <button
                key={v.id}
                onClick={() => toggleOption(v.id)}
                className={`px-2.5 py-1 rounded-sm text-[11px] border transition-colors flex items-center gap-1.5 ${
                  active
                    ? "bg-[#7A0C13]/20 border-[#7A0C13] text-white"
                    : "bg-[#2a2a2a] border-[#3a3a3a] text-[#aaa] hover:text-white"
                }`}
              >
                {active && <Check size={11} className="text-[#e09a9e]" />}
                <span>{v.name}</span>
              </button>
            );
          })}
        </div>

        {/* Side-by-side Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className={`grid gap-5 ${effectiveSelectedIds.length === 3 ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 md:grid-cols-2"}`}>
            {effectiveSelectedIds.map((id) => {
              const isOrig = id === "original";
              const variation = isOrig ? null : variations.find((v) => v.id === id);
              const previewUrl = previews.get(id);
              const isActive = !isOrig && id === activeVariationId;

              return (
                <div
                  key={id}
                  className={`bg-[#252525] border rounded-md overflow-hidden flex flex-col ${
                    isActive ? "border-[#7A0C13]" : "border-[#363636]"
                  }`}
                >
                  <div className="px-4 py-3 border-b border-[#333] flex items-center justify-between bg-[#2a2a2a]">
                    <div>
                      <div className="text-sm font-serif text-white">
                        {isOrig ? "Original Design" : variation?.name}
                      </div>
                      <div className="text-[10px] text-[#888] mt-0.5">
                        {isOrig
                          ? "Unmodified uploaded rug"
                          : `${formatRugDimensions(variation!.dimensions)} · ${variation!.materialPreference}`}
                      </div>
                    </div>
                    {!isOrig && (
                      <button
                        onClick={() => {
                          onSelectVariation(id);
                          onClose();
                        }}
                        className={`px-2.5 py-1 rounded-sm text-[10px] uppercase tracking-wider ${
                          isActive
                            ? "bg-[#7A0C13] text-white"
                            : "bg-[#333] text-[#ccc] hover:bg-[#444]"
                        }`}
                      >
                        {isActive ? "Active" : "Edit This"}
                      </button>
                    )}
                  </div>

                  {/* Preview Image */}
                  <div className="p-4 bg-[#1a1a1a] flex items-center justify-center min-h-[220px]">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={isOrig ? "Original rug" : variation?.name}
                        className="max-h-64 w-auto object-contain rounded-sm shadow-lg"
                      />
                    ) : (
                      <span className="text-[11px] text-[#666]">Preview unavailable</span>
                    )}
                  </div>

                  {/* Mappings */}
                  <div className="p-4 space-y-2 flex-1">
                    <div className="text-[10px] uppercase tracking-wider text-[#888]">
                      {isOrig ? "Original Palette" : `Colour Mappings (${variation?.colorMappings.length || 0})`}
                    </div>
                    {isOrig ? (
                      <div className="flex flex-wrap gap-1.5">
                        {clusters.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center gap-1.5 bg-[#1e1e1e] border border-[#333] rounded-sm px-2 py-1"
                          >
                            <span className="w-3.5 h-3.5 rounded-sm border border-[#555]" style={{ background: c.originalHex }} />
                            <span className="text-[10px] font-mono text-[#bbb]">{c.originalHex.toUpperCase()}</span>
                          </div>
                        ))}
                      </div>
                    ) : variation && variation.colorMappings.length > 0 ? (
                      <div className="space-y-1.5">
                        {variation.colorMappings.map((m) => {
                          const orig = clusters.find((c) => c.id === m.clusterId);
                          return (
                            <div
                              key={m.clusterId}
                              className="flex items-center gap-2 bg-[#1e1e1e] border border-[#333] rounded-sm px-2.5 py-1.5 text-[11px]"
                            >
                              <span
                                className="w-4 h-4 rounded-sm border border-[#555] shrink-0"
                                style={{ background: orig?.originalHex || "#888" }}
                              />
                              <ArrowRight size={12} className="text-[#666] shrink-0" />
                              <span
                                className="w-4 h-4 rounded-sm border border-[#555] shrink-0"
                                style={{ background: m.targetHex }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[#eee] truncate">
                                  {m.yarnShade ? m.yarnShade.name : m.targetHex.toUpperCase()}
                                </div>
                                {m.yarnShade && (
                                  <div className="text-[9px] font-mono text-[#999]">
                                    {m.yarnShade.code} · {m.yarnShade.material}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#666] italic">No colour changes applied yet.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

