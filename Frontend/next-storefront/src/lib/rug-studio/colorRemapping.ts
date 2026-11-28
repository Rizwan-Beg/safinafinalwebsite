/**
 * SAFINA RUG STUDIO — Texture-Preserving Colour Remapping Engine
 * 
 * This is the core image-processing engine. It replaces selected colours
 * while preserving the rug's original texture, shading, highlights, shadows,
 * yarn variation, and pattern details.
 * 
 * Pipeline:
 * 1. For each pixel, determine its cluster membership
 * 2. If that cluster has a colour replacement, remap the pixel
 * 3. Remapping preserves the original luminance structure (L channel in LAB)
 * 4. The chromaticity (a, b channels) is shifted to the target colour
 * 5. Local contrast and luminance variation are preserved
 * 
 * This is NON-DESTRUCTIVE: always works from the original image data.
 */

import { type LABColor, rgbToLab, labToRgb } from './colorSpace';
import type { ColorCluster } from './kMeansClustering';
import { type WoolYarnShade, type WoolYarnShadeRef, toWoolYarnShadeRef } from './woolYarnLibrary';

export interface ColorMapping {
  clusterId: number;
  targetHex: string;
  targetRgb: { r: number; g: number; b: number };
  targetLab: LABColor;
  /** Linked Safina Wool Yarn Shade reference (primary manufacturing workflow) */
  yarnShade?: WoolYarnShadeRef;
}

export type FringeColorId = 'white' | 'brown' | 'black';

export const FRINGE_COLOR_OPTIONS: Array<{
  id: FringeColorId;
  label: string;
  hex: string;
}> = [
  { id: 'white', label: 'White', hex: '#F5F5F0' },
  { id: 'brown', label: 'Brown', hex: '#6B4423' },
  { id: 'black', label: 'Black', hex: '#1F1F1F' },
];

export interface FringeConfig {
  enabled: boolean;
  colorOption: FringeColorId;
  targetHex: string;
}

export interface RemapOptions {
  /** How much of the original luminance to preserve [0-1]. Default 0.85 */
  luminancePreservation: number;
  /** Chromaticity blend strength [0-1]. 1 = full replacement. Default 1.0 */
  chromaticityStrength: number;
  /** Edge preservation strength [0-1]. Higher = sharper edges. Default 0.5 */
  edgePreservation: number;
  /** Soft mask feathering — how gradually the replacement blends at cluster boundaries. Default 0.3 */
  maskFeathering: number;
}

const DEFAULT_OPTIONS: RemapOptions = {
  luminancePreservation: 0.85,
  chromaticityStrength: 1.0,
  edgePreservation: 0.5,
  maskFeathering: 0.3,
};

/**
 * Compute soft mask weights for a cluster.
 * Instead of a hard 0/1 mask, pixels near cluster boundaries get
 * intermediate weights based on colour distance to cluster centroid.
 */
function computeSoftMask(
  pixelIndex: number,
  imageData: Uint8ClampedArray,
  clusterId: number,
  assignments: Int32Array,
  clusters: ColorCluster[],
  feathering: number
): number {
  if (assignments[pixelIndex] !== clusterId) return 0;

  // Base weight is 1.0 for assigned pixels
  let weight = 1.0;

  // Apply feathering: reduce weight for pixels close to cluster boundaries
  if (feathering > 0) {
    const offset = pixelIndex * 4;
    const pixelLab = rgbToLab(imageData[offset], imageData[offset + 1], imageData[offset + 2]);
    const centroid = clusters[clusterId].centroid;

    const dL = pixelLab.L - centroid.L;
    const da = pixelLab.a - centroid.a;
    const db = pixelLab.b - centroid.b;
    const dist = Math.sqrt(dL * dL + da * da + db * db);

    // Softened weight — keep full replacement across shaded wool variation within cluster
    const featherDist = 45 * feathering;
    if (dist > featherDist) {
      weight = Math.max(0.15, 1 - (dist - featherDist) / (featherDist * 2.5));
    }
  }

  return weight;
}

/**
 * Apply all colour mappings to produce the final image.
 * 
 * This operates on the ORIGINAL image data — never on previously recoloured output.
 * This ensures non-destructive editing: changing one colour and then changing it
 * again produces the same result as if only the final colour were applied.
 */
export function applyColorRemapping(
  originalImageData: Uint8ClampedArray,
  width: number,
  height: number,
  clusters: ColorCluster[],
  assignments: Int32Array,
  colorMappings: ColorMapping[],
  maskOverrides: Map<number, Float32Array> | null,
  options: Partial<RemapOptions> = {},
  fringeConfig?: FringeConfig | null,
  rugMask?: Uint8Array | null,
  fringeMask?: Uint8Array | null,
  detachBackground?: boolean,
  rugAlphaMask?: Float32Array | null
): Uint8ClampedArray {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const totalPixels = width * height;
  const output = new Uint8ClampedArray(originalImageData);

  // Build lookup: clusterId → mapping
  const mappingLookup = new Map<number, ColorMapping>();
  for (const mapping of colorMappings) {
    mappingLookup.set(mapping.clusterId, mapping);
  }

  // Precompute cluster centroid LABs for luminance reference
  const clusterLuminanceRange = new Map<number, { minL: number; maxL: number; meanL: number }>();
  
  // Quick scan to get luminance stats per cluster
  const clusterLSums = new Float64Array(clusters.length);
  const clusterLMins = new Float64Array(clusters.length).fill(100);
  const clusterLMaxs = new Float64Array(clusters.length).fill(0);
  const clusterCounts = new Int32Array(clusters.length);

  // Sample for stats (every 4th pixel for speed)
  for (let i = 0; i < totalPixels; i += 4) {
    const cId = assignments[i];
    if (cId < 0 || cId >= clusters.length) continue;
    if (!mappingLookup.has(cId)) continue;

    const off = i * 4;
    const lab = rgbToLab(originalImageData[off], originalImageData[off + 1], originalImageData[off + 2]);
    clusterLSums[cId] += lab.L;
    if (lab.L < clusterLMins[cId]) clusterLMins[cId] = lab.L;
    if (lab.L > clusterLMaxs[cId]) clusterLMaxs[cId] = lab.L;
    clusterCounts[cId]++;
  }

  for (let c = 0; c < clusters.length; c++) {
    if (clusterCounts[c] > 0) {
      clusterLuminanceRange.set(c, {
        minL: clusterLMins[c],
        maxL: clusterLMaxs[c],
        meanL: clusterLSums[c] / clusterCounts[c],
      });
    }
  }

  // Process each pixel
  for (let i = 0; i < totalPixels; i++) {
    const offset = i * 4;

    // Detach background: apply soft alpha cutout when enabled
    if (detachBackground && rugMask) {
      if (rugMask[i] === 0) {
        const a = rugAlphaMask ? rugAlphaMask[i] : 0;
        output[offset + 3] = Math.round(originalImageData[offset + 3] * a);
        continue;
      } else if (rugAlphaMask && rugAlphaMask[i] < 1) {
        output[offset + 3] = Math.round(originalImageData[offset + 3] * rugAlphaMask[i]);
      }
    }

    // Rug mask & fringe mask take strict priority: never recolour background or fringe threads
    if (rugMask && rugMask[i] === 0) continue;
    if (fringeMask && fringeMask[i] === 1) continue;

    const clusterId = assignments[i];
    if (clusterId < 0) continue;
    const mapping = mappingLookup.get(clusterId);
    if (!mapping) continue;

    // Check mask override
    let maskWeight = 1.0;
    if (maskOverrides) {
      const clusterMask = maskOverrides.get(clusterId);
      if (clusterMask) {
        maskWeight = clusterMask[i];
      }
    }

    // Compute soft mask if no manual override
    if (!maskOverrides || !maskOverrides.has(clusterId)) {
      maskWeight = computeSoftMask(i, originalImageData, clusterId, assignments, clusters, opts.maskFeathering);
    }

    if (maskWeight <= 0.001) continue;

    // Get original pixel in LAB
    const origLab = rgbToLab(
      originalImageData[offset],
      originalImageData[offset + 1],
      originalImageData[offset + 2]
    );

    // Get target colour LAB
    const targetLab = mapping.targetLab;

    // === TEXTURE-PRESERVING REMAPPING ===
    
    // 1. Compute luminance offset from cluster mean
    const lumRange = clusterLuminanceRange.get(clusterId);
    const meanL = lumRange?.meanL ?? clusters[clusterId].centroid.L;
    const rangeL = (lumRange?.maxL ?? 100) - (lumRange?.minL ?? 0);
    
    // Relative luminance position within the cluster
    const lumOffset = origLab.L - meanL;
    
    // 2. Scale the luminance offset to the target colour's luminance
    // This preserves texture details (shadows, highlights) while shifting overall brightness
    const targetMeanL = targetLab.L;
    const lumScale = rangeL > 1 ? Math.min(2.0, (100 - Math.abs(targetMeanL - 50)) / Math.max(1, 100 - Math.abs(meanL - 50))) : 1;
    
    // Blended luminance: mix original structure with target brightness
    const preservedL = targetMeanL + lumOffset * lumScale * opts.luminancePreservation;
    const targetL = targetLab.L + lumOffset * 0.3; // less preservation path
    const finalL = Math.max(0, Math.min(100,
      preservedL * opts.luminancePreservation + targetL * (1 - opts.luminancePreservation)
    ));

    // 3. Chromaticity remapping — shift a,b channels to target
    const finalA = origLab.a * (1 - opts.chromaticityStrength) + targetLab.a * opts.chromaticityStrength;
    const finalB = origLab.b * (1 - opts.chromaticityStrength) + targetLab.b * opts.chromaticityStrength;

    // 4. Convert back to RGB
    const remapped = labToRgb(finalL, finalA, finalB);

    // 5. Blend with original based on mask weight
    output[offset] = Math.round(originalImageData[offset] * (1 - maskWeight) + remapped.r * maskWeight);
    output[offset + 1] = Math.round(originalImageData[offset + 1] * (1 - maskWeight) + remapped.g * maskWeight);
    output[offset + 2] = Math.round(originalImageData[offset + 2] * (1 - maskWeight) + remapped.b * maskWeight);
    // Alpha stays the same
  }

  // Independent fringe colour remapping — strictly restricted to detected/painted fringe threads
  if (fringeConfig?.enabled && fringeConfig.targetHex && fringeMask) {
    const selectedOption = FRINGE_COLOR_OPTIONS.find((o) => o.id === fringeConfig.colorOption);
    const rawHex = selectedOption ? selectedOption.hex : fringeConfig.targetHex;
    const hex = rawHex.startsWith('#') ? rawHex : `#${rawHex}`;
    const fr = parseInt(hex.slice(1, 3), 16);
    const fg = parseInt(hex.slice(3, 5), 16);
    const fb = parseInt(hex.slice(5, 7), 16);
    const targetLab = rgbToLab(fr, fg, fb);

    // Compute mean luminance of the detected fringe threads for texture-preserving shading
    let lumSum = 0;
    let lumCount = 0;
    for (let i = 0; i < totalPixels; i++) {
      if (fringeMask[i] !== 1) continue;
      if (rugMask && rugMask[i] === 0) continue;
      const off = i * 4;
      if (originalImageData[off + 3] < 10) continue;
      const lab = rgbToLab(originalImageData[off], originalImageData[off + 1], originalImageData[off + 2]);
      lumSum += lab.L;
      lumCount++;
    }
    const meanFringeL = lumCount > 0 ? lumSum / lumCount : 75;

    for (let i = 0; i < totalPixels; i++) {
      if (fringeMask[i] !== 1) continue;
      if (rugMask && rugMask[i] === 0) continue;
      const offset = i * 4;
      if (originalImageData[offset + 3] < 10) continue;

      const origLab = rgbToLab(
        originalImageData[offset],
        originalImageData[offset + 1],
        originalImageData[offset + 2]
      );

      const lumOffset = origLab.L - meanFringeL;
      const finalL = Math.max(0, Math.min(100, targetLab.L + lumOffset * 0.65));
      const remapped = labToRgb(finalL, targetLab.a, targetLab.b);

      output[offset] = remapped.r;
      output[offset + 1] = remapped.g;
      output[offset + 2] = remapped.b;
    }
  }

  return output;
}

/**
 * Create a ColorMapping from cluster and target hex (legacy / non-standard fallback).
 */
export function createColorMapping(clusterId: number, targetHex: string): ColorMapping {
  const hex = targetHex.startsWith('#') ? targetHex : `#${targetHex}`;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const lab = rgbToLab(r, g, b);

  return {
    clusterId,
    targetHex: hex,
    targetRgb: { r, g, b },
    targetLab: lab,
  };
}

/**
 * Create a ColorMapping linked to a WoolYarnShade from the library.
 */
export function createYarnColorMapping(clusterId: number, shade: WoolYarnShade): ColorMapping {
  const lab = rgbToLab(shade.rgb.r, shade.rgb.g, shade.rgb.b);
  return {
    clusterId,
    targetHex: shade.hex,
    targetRgb: { ...shade.rgb },
    targetLab: lab,
    yarnShade: toWoolYarnShadeRef(shade),
  };
}

