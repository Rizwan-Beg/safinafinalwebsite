"use client";

import React from "react";
import { Ruler, AlertTriangle, Lock, Unlock } from "lucide-react";
import {
  STANDARD_RUG_SIZES,
  type DimensionUnit,
  type RugDimensionsSpec,
  cmToUnit,
  unitToCm,
  feetToCm,
  roundDimension,
  formatRugDimensions,
  checkAspectRatioCompatibility,
} from "@/lib/rug-studio/rugDimensions";
import { MATERIAL_PREFERENCES } from "@/lib/rug-studio/woolYarnLibrary";

interface RugSpecificationsPanelProps {
  dimensions: RugDimensionsSpec;
  materialPreference: string;
  imageWidth: number;
  imageHeight: number;
  onChangeDimensions: (patch: Partial<RugDimensionsSpec>) => void;
  onChangeMaterial: (material: string) => void;
}

export default function RugSpecificationsPanel({
  dimensions,
  materialPreference,
  imageWidth,
  imageHeight,
  onChangeDimensions,
  onChangeMaterial,
}: RugSpecificationsPanelProps) {
  const aspectCheck = checkAspectRatioCompatibility(dimensions, imageWidth, imageHeight);

  const displayWidth = roundDimension(cmToUnit(dimensions.widthCm, dimensions.unit), dimensions.unit);
  const displayLength = roundDimension(cmToUnit(dimensions.lengthCm, dimensions.unit), dimensions.unit);

  const handleSelectStandardSize = (sizeId: string) => {
    const found = STANDARD_RUG_SIZES.find((s) => s.id === sizeId);
    if (!found) return;

    if (found.isCustom) {
      onChangeDimensions({ selectedSizeId: found.id, isCustom: true });
      return;
    }

    onChangeDimensions({
      selectedSizeId: found.id,
      isCustom: false,
      widthCm: feetToCm(found.widthFt),
      lengthCm: feetToCm(found.lengthFt),
    });
  };

  const handleCustomDimensionChange = (field: "width" | "length", rawValue: string) => {
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed) || parsed < 0) return;

    const newCm = unitToCm(parsed, dimensions.unit);
    if (dimensions.lockAspectRatio && imageWidth > 0 && imageHeight > 0) {
      const imgShort = Math.min(imageWidth, imageHeight);
      const imgLong = Math.max(imageWidth, imageHeight);
      const ratio = imgShort / imgLong;
      if (field === "width") {
        onChangeDimensions({
          selectedSizeId: "custom",
          isCustom: true,
          widthCm: newCm,
          lengthCm: ratio > 0 ? newCm / ratio : dimensions.lengthCm,
        });
      } else {
        onChangeDimensions({
          selectedSizeId: "custom",
          isCustom: true,
          lengthCm: newCm,
          widthCm: newCm * ratio,
        });
      }
    } else {
      onChangeDimensions({
        selectedSizeId: "custom",
        isCustom: true,
        ...(field === "width" ? { widthCm: newCm } : { lengthCm: newCm }),
      });
    }
  };

  const handleUnitChange = (newUnit: DimensionUnit) => {
    onChangeDimensions({ unit: newUnit });
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4">
      {/* Selected Summary */}
      <div className="bg-[#2a2a2a] border border-[#3a3a3a] rounded-sm p-2.5">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[9px] uppercase tracking-[0.15em] text-[#888]">Selected Rug Size</span>
          <Ruler size={12} className="text-[#7A0C13]" />
        </div>
        <div className="text-sm font-serif text-white">{formatRugDimensions(dimensions)}</div>
        <div className="text-[10px] text-[#888] mt-0.5 truncate">{materialPreference}</div>
      </div>

      {/* Unit Switcher */}
      <div className="space-y-1.5">
        <span className="text-[10px] text-[#888] uppercase tracking-wider">Measurement Unit</span>
        <div className="grid grid-cols-3 gap-1 bg-[#1b1b1b] p-1 rounded-sm border border-[#333]">
          {(["ft", "in", "cm"] as DimensionUnit[]).map((unit) => (
            <button
              key={unit}
              onClick={() => handleUnitChange(unit)}
              className={`py-1 text-[10px] uppercase tracking-wider rounded-sm transition-colors ${
                dimensions.unit === unit
                  ? "bg-[#7A0C13] text-white font-medium"
                  : "text-[#999] hover:text-white"
              }`}
            >
              {unit === "ft" ? "Feet" : unit === "in" ? "Inches" : "cm"}
            </button>
          ))}
        </div>
      </div>

      {/* Standard Sizes */}
      <div className="space-y-1.5">
        <span className="text-[10px] text-[#888] uppercase tracking-wider">Standard Sizes</span>
        <div className="grid grid-cols-2 gap-1.5">
          {STANDARD_RUG_SIZES.map((size) => {
            const isActive = dimensions.selectedSizeId === size.id;
            return (
              <button
                key={size.id}
                onClick={() => handleSelectStandardSize(size.id)}
                className={`px-2 py-1.5 text-[10px] rounded-sm border text-left transition-all ${
                  isActive
                    ? "bg-[#7A0C13]/20 border-[#7A0C13] text-white"
                    : "bg-[#2a2a2a] border-[#3a3a3a] text-[#bbb] hover:border-[#555]"
                } ${size.isCustom ? "col-span-2 text-center" : ""}`}
              >
                {size.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Dimensions */}
      <div className="space-y-2 pt-2 border-t border-[#333]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-[#888] uppercase tracking-wider">Dimensions ({dimensions.unit})</span>
          <button
            onClick={() => onChangeDimensions({ lockAspectRatio: !dimensions.lockAspectRatio })}
            title="Maintain original rug aspect ratio when editing custom dimensions"
            className={`flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-sm border transition-colors ${
              dimensions.lockAspectRatio
                ? "border-[#7A0C13]/60 text-[#e09a9e] bg-[#7A0C13]/15"
                : "border-[#444] text-[#888] hover:text-[#ccc]"
            }`}
          >
            {dimensions.lockAspectRatio ? <Lock size={10} /> : <Unlock size={10} />}
            <span>{dimensions.lockAspectRatio ? "Ratio Locked" : "Free Ratio"}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[9px] text-[#777] uppercase mb-1">Width ({dimensions.unit})</label>
            <input
              type="number"
              min={0.5}
              step={dimensions.unit === "cm" ? 5 : 0.5}
              value={displayWidth}
              onChange={(e) => handleCustomDimensionChange("width", e.target.value)}
              className="w-full bg-[#2b2b2b] border border-[#444] rounded-sm px-2 py-1.5 text-[11px] text-white font-mono focus:outline-none focus:border-[#7A0C13]"
            />
          </div>
          <div>
            <label className="block text-[9px] text-[#777] uppercase mb-1">Length ({dimensions.unit})</label>
            <input
              type="number"
              min={0.5}
              step={dimensions.unit === "cm" ? 5 : 0.5}
              value={displayLength}
              onChange={(e) => handleCustomDimensionChange("length", e.target.value)}
              className="w-full bg-[#2b2b2b] border border-[#444] rounded-sm px-2 py-1.5 text-[11px] text-white font-mono focus:outline-none focus:border-[#7A0C13]"
            />
          </div>
        </div>
      </div>

      {/* Aspect Ratio Warning */}
      {aspectCheck.warning && (
        <div className="bg-amber-950/40 border border-amber-700/50 rounded-sm p-2.5 flex items-start gap-2">
          <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[10px] text-amber-200/90 leading-relaxed">{aspectCheck.warning}</p>
        </div>
      )}

      {/* Material Preference */}
      <div className="space-y-1.5 pt-2 border-t border-[#333]">
        <span className="text-[10px] text-[#888] uppercase tracking-wider">Yarn Material Preference</span>
        <select
          value={materialPreference}
          onChange={(e) => onChangeMaterial(e.target.value)}
          className="w-full bg-[#2b2b2b] border border-[#444] rounded-sm px-2 py-1.5 text-[11px] text-[#ddd] focus:outline-none focus:border-[#7A0C13]"
        >
          {MATERIAL_PREFERENCES.map((mat) => (
            <option key={mat} value={mat}>
              {mat}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

