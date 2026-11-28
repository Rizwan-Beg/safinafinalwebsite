"use client";

import React, { useMemo, useState } from "react";
import { Search, X, Check, Sparkles, Info } from "lucide-react";
import {
  WOOL_COLOUR_FAMILIES,
  WOOL_YARN_SHADES,
  YARN_LIBRARY_META,
  type WoolColourFamily,
  type WoolYarnShade,
  filterWoolShades,
  findClosestWoolShades,
} from "@/lib/rug-studio/woolYarnLibrary";

interface WoolYarnLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  originalHex: string;
  selectedShadeId?: string;
  onSelectShade: (shade: WoolYarnShade) => void;
}

export default function WoolYarnLibraryModal({
  isOpen,
  onClose,
  originalHex,
  selectedShadeId,
  onSelectShade,
}: WoolYarnLibraryModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFamily, setSelectedFamily] = useState<WoolColourFamily | "All">("All");
  const [availableOnly, setAvailableOnly] = useState(true);

  const closestMatches = useMemo(
    () => findClosestWoolShades(originalHex, 5, true, WOOL_YARN_SHADES),
    [originalHex]
  );

  const filteredShades = useMemo(
    () =>
      filterWoolShades(
        {
          query: searchQuery,
          family: selectedFamily,
          availableOnly,
        },
        WOOL_YARN_SHADES
      ),
    [searchQuery, selectedFamily, availableOnly]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-[#1e1e1e] border border-[#3a3a3a] rounded-lg w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#333] flex items-center justify-between bg-[#242424]">
          <div>
            <h2 className="text-base font-serif text-white tracking-wide">
              Safina Wool Yarn Colour Library
            </h2>
            <p className="text-[11px] text-[#999] mt-0.5">
              Select a manufacturing wool yarn shade to replace the detected rug colour
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-sm flex items-center justify-center text-[#888] hover:text-white hover:bg-[#333] transition-colors"
            aria-label="Close library"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sample Dataset Notice */}
        <div className="px-5 py-2 bg-[#2a241b] border-b border-[#4a3b24] flex items-center gap-2 text-[11px] text-amber-200/90">
          <Info size={14} className="text-amber-400 shrink-0" />
          <span>{YARN_LIBRARY_META.notice}</span>
        </div>

        {/* Original Colour + Search & Filter Bar */}
        <div className="px-5 py-3 border-b border-[#333] bg-[#222] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Original colour badge */}
            <div className="flex items-center gap-2.5 bg-[#2a2a2a] border border-[#3a3a3a] rounded-sm px-3 py-1.5">
              <div
                className="w-6 h-6 rounded-sm border border-[#555]"
                style={{ background: originalHex }}
              />
              <div>
                <div className="text-[9px] uppercase tracking-wider text-[#888]">Original Rug Colour</div>
                <div className="text-[11px] font-mono text-[#eee]">{originalHex.toUpperCase()}</div>
              </div>
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#777]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shade name, code, material…"
                className="w-full bg-[#2b2b2b] border border-[#444] rounded-sm pl-8 pr-3 py-1.5 text-[11px] text-white placeholder-[#777] focus:outline-none focus:border-[#7A0C13]"
              />
            </div>

            {/* Available Only */}
            <label className="flex items-center gap-2 text-[11px] text-[#ccc] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="accent-[#7A0C13]"
              />
              <span>Available shades only</span>
            </label>
          </div>

          {/* Family Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(["All", ...WOOL_COLOUR_FAMILIES] as const).map((fam) => {
              const active = selectedFamily === fam;
              return (
                <button
                  key={fam}
                  onClick={() => setSelectedFamily(fam)}
                  className={`px-2.5 py-1 rounded-sm text-[10px] uppercase tracking-wider whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#7A0C13] text-white"
                      : "bg-[#2c2c2c] text-[#aaa] hover:bg-[#363636] hover:text-white"
                  }`}
                >
                  {fam}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Closest Matches */}
          {!searchQuery && selectedFamily === "All" && closestMatches.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.15em] text-[#aaa]">
                <Sparkles size={12} className="text-[#7A0C13]" />
                <span>Closest Matching Wool Shades</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {closestMatches.map(({ shade }) => {
                  const isSelected = selectedShadeId === shade.id;
                  return (
                    <button
                      key={shade.id}
                      onClick={() => {
                        onSelectShade(shade);
                        onClose();
                      }}
                      className={`p-2 rounded-sm border text-left transition-all ${
                        isSelected
                          ? "border-[#7A0C13] bg-[#7A0C13]/15"
                          : "border-[#3a3a3a] bg-[#262626] hover:border-[#666]"
                      }`}
                    >
                      <div
                        className="w-full h-10 rounded-sm border border-black/20 mb-1.5"
                        style={{ background: shade.hex }}
                      />
                      <div className="text-[11px] text-white font-medium truncate">{shade.name}</div>
                      <div className="text-[10px] text-[#999] font-mono">{shade.code}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* All Filtered Shades */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.15em] text-[#888]">
              <span>
                {selectedFamily === "All" ? "All Wool Shades" : `${selectedFamily} Family`} ({filteredShades.length})
              </span>
            </div>

            {filteredShades.length === 0 ? (
              <div className="text-center py-12 text-[12px] text-[#777]">
                No wool yarn shades match your current search or filter.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredShades.map((shade) => {
                  const isSelected = selectedShadeId === shade.id;
                  return (
                    <button
                      key={shade.id}
                      disabled={!shade.available}
                      onClick={() => {
                        if (!shade.available) return;
                        onSelectShade(shade);
                        onClose();
                      }}
                      className={`group relative rounded-sm border p-2.5 text-left transition-all ${
                        !shade.available
                          ? "opacity-50 cursor-not-allowed border-[#333] bg-[#1a1a1a]"
                          : isSelected
                          ? "border-[#7A0C13] bg-[#7A0C13]/20 ring-1 ring-[#7A0C13]"
                          : "border-[#3a3a3a] bg-[#262626] hover:border-[#666] hover:bg-[#2c2c2c]"
                      }`}
                    >
                      <div
                        className="w-full h-16 rounded-sm border border-black/20 mb-2 relative overflow-hidden"
                        style={{ background: shade.hex }}
                      >
                        {isSelected && (
                          <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#7A0C13] text-white flex items-center justify-center shadow">
                            <Check size={12} />
                          </div>
                        )}
                        {!shade.available && (
                          <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                            <span className="text-[9px] uppercase tracking-wider text-white bg-black/70 px-2 py-0.5 rounded-sm">
                              Unavailable
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="text-[11px] text-white font-medium truncate">{shade.name}</div>
                      <div className="flex items-center justify-between mt-0.5">
                        <span className="text-[10px] font-mono text-[#c8a2a4]">{shade.code}</span>
                        <span className="text-[9px] font-mono text-[#777]">{shade.hex}</span>
                      </div>
                      <div className="text-[9px] text-[#888] mt-1 truncate">{shade.material}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

