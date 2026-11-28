/**
 * SAFINA RUG STUDIO — Rug Size & Dimensions Utilities
 *
 * Configurable standard rug sizes, unit conversions (ft, in, cm),
 * and aspect ratio validation against the uploaded rug photograph.
 */

export type DimensionUnit = 'ft' | 'in' | 'cm';

export interface StandardRugSize {
  id: string;
  label: string;
  widthFt: number;
  lengthFt: number;
  isCustom?: boolean;
}

export interface RugDimensionsSpec {
  selectedSizeId: string;
  isCustom: boolean;
  /** Canonical width in centimetres for lossless unit switching */
  widthCm: number;
  /** Canonical length in centimetres for lossless unit switching */
  lengthCm: number;
  /** Active display unit */
  unit: DimensionUnit;
  /** Maintain original rug aspect ratio when editing custom dimensions */
  lockAspectRatio: boolean;
}

export const CM_PER_INCH = 2.54;
export const CM_PER_FOOT = 30.48;
export const INCHES_PER_FOOT = 12;

/**
 * Configurable standard rug sizes.
 * Edit or extend this list to update available standard sizes across the studio.
 */
export const STANDARD_RUG_SIZES: StandardRugSize[] = [
  { id: '3x5', label: '3 × 5 ft', widthFt: 3, lengthFt: 5 },
  { id: '4x6', label: '4 × 6 ft', widthFt: 4, lengthFt: 6 },
  { id: '5x8', label: '5 × 8 ft', widthFt: 5, lengthFt: 8 },
  { id: '6x9', label: '6 × 9 ft', widthFt: 6, lengthFt: 9 },
  { id: '8x10', label: '8 × 10 ft', widthFt: 8, lengthFt: 10 },
  { id: '9x12', label: '9 × 12 ft', widthFt: 9, lengthFt: 12 },
  { id: '10x14', label: '10 × 14 ft', widthFt: 10, lengthFt: 14 },
  { id: '12x15', label: '12 × 15 ft', widthFt: 12, lengthFt: 15 },
  { id: 'custom', label: 'Custom size', widthFt: 0, lengthFt: 0, isCustom: true },
];

export const DEFAULT_RUG_SIZE_ID = '8x10';

export function feetToCm(feet: number): number {
  return feet * CM_PER_FOOT;
}

export function inchesToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

export function cmToUnit(cm: number, unit: DimensionUnit): number {
  if (unit === 'cm') return cm;
  if (unit === 'in') return cm / CM_PER_INCH;
  return cm / CM_PER_FOOT;
}

export function unitToCm(value: number, unit: DimensionUnit): number {
  if (unit === 'cm') return value;
  if (unit === 'in') return value * CM_PER_INCH;
  return value * CM_PER_FOOT;
}

export function roundDimension(value: number, unit: DimensionUnit): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (unit === 'cm') return Math.round(value * 10) / 10;
  return Math.round(value * 100) / 100;
}

export function createDefaultRugDimensions(): RugDimensionsSpec {
  const defaultSize =
    STANDARD_RUG_SIZES.find((s) => s.id === DEFAULT_RUG_SIZE_ID) || STANDARD_RUG_SIZES[0];
  return {
    selectedSizeId: defaultSize.id,
    isCustom: false,
    widthCm: feetToCm(defaultSize.widthFt),
    lengthCm: feetToCm(defaultSize.lengthFt),
    unit: 'ft',
    lockAspectRatio: true,
  };
}

export function formatDimensionValue(cm: number, unit: DimensionUnit): string {
  const val = roundDimension(cmToUnit(cm, unit), unit);
  return Number.isInteger(val) ? String(val) : val.toFixed(unit === 'cm' ? 1 : 2).replace(/\.?0+$/, '');
}

export function formatRugDimensions(spec: RugDimensionsSpec): string {
  const w = formatDimensionValue(spec.widthCm, spec.unit);
  const l = formatDimensionValue(spec.lengthCm, spec.unit);
  return `${w} × ${l} ${spec.unit}`;
}

export interface AspectRatioCheckResult {
  matches: boolean;
  diffPercent: number;
  imageAspect: number;
  specAspect: number;
  warning: string | null;
}

/**
 * Compare the selected physical rug dimensions against the original uploaded
 * rug image's aspect ratio. Uses orientation-normalized ratios (short/long)
 * so a rug photographed horizontally vs vertically is still compared fairly.
 */
export function checkAspectRatioCompatibility(
  spec: RugDimensionsSpec,
  imageWidth: number,
  imageHeight: number,
  thresholdPct: number = 15
): AspectRatioCheckResult {
  if (imageWidth <= 0 || imageHeight <= 0 || spec.widthCm <= 0 || spec.lengthCm <= 0) {
    return {
      matches: true,
      diffPercent: 0,
      imageAspect: 1,
      specAspect: 1,
      warning: null,
    };
  }

  const imgRatio = Math.min(imageWidth, imageHeight) / Math.max(imageWidth, imageHeight);
  const specRatio = Math.min(spec.widthCm, spec.lengthCm) / Math.max(spec.widthCm, spec.lengthCm);
  const diffPercent = Math.abs(imgRatio - specRatio) / imgRatio * 100;
  const matches = diffPercent <= thresholdPct;

  return {
    matches,
    diffPercent: Math.round(diffPercent),
    imageAspect: imgRatio,
    specAspect: specRatio,
    warning: matches
      ? null
      : `Selected size (${formatRugDimensions(spec)}) differs by ~${Math.round(diffPercent)}% from the original rug's aspect ratio. The rug image will not be stretched or distorted.`,
  };
}

