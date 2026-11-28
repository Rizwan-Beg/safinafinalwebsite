/**
 * SAFINA RUG STUDIO — K-Means Clustering in CIELAB space
 * 
 * Clusters pixel colours using perceptual CIELAB distance for accurate
 * colour palette extraction from rug photographs.
 */

import { type LABColor, rgbToLab, labToRgb, deltaE76, rgbToHex } from './colorSpace';

export interface ColorCluster {
  id: number;
  centroid: LABColor;
  rgb: { r: number; g: number; b: number };
  hex: string;
  pixelCount: number;
  percentage: number;
  /** Original colour (never modified by user replacements) */
  originalHex: string;
  originalRgb: { r: number; g: number; b: number };
}

interface PixelLab {
  L: number;
  a: number;
  b: number;
  origIndex: number; // position in the downsampled pixel array
}

/**
 * K-Means++ initialisation for better convergence.
 */
function kMeansPlusPlusInit(pixels: PixelLab[], k: number): LABColor[] {
  const centroids: LABColor[] = [];
  const rng = () => Math.random();

  // Pick the first centroid at random
  const first = pixels[Math.floor(rng() * pixels.length)];
  centroids.push({ L: first.L, a: first.a, b: first.b });

  for (let i = 1; i < k; i++) {
    // Compute distances to nearest existing centroid
    const distances = new Float64Array(pixels.length);
    let totalDist = 0;
    for (let j = 0; j < pixels.length; j++) {
      let minDist = Infinity;
      for (const c of centroids) {
        const d = deltaE76({ L: pixels[j].L, a: pixels[j].a, b: pixels[j].b }, c);
        if (d < minDist) minDist = d;
      }
      distances[j] = minDist * minDist;
      totalDist += distances[j];
    }

    // Weighted random pick
    let target = rng() * totalDist;
    for (let j = 0; j < pixels.length; j++) {
      target -= distances[j];
      if (target <= 0) {
        centroids.push({ L: pixels[j].L, a: pixels[j].a, b: pixels[j].b });
        break;
      }
    }

    // Fallback
    if (centroids.length <= i) {
      const idx = Math.floor(rng() * pixels.length);
      centroids.push({ L: pixels[idx].L, a: pixels[idx].a, b: pixels[idx].b });
    }
  }

  return centroids;
}

/**
 * Run K-Means clustering on pixel data.
 * 
 * @param imageData - Raw RGBA pixel buffer
 * @param width - Image width
 * @param height - Image height
 * @param k - Number of clusters
 * @param maxIterations - Maximum K-Means iterations
 * @param sampleRate - Downsample factor (1 = every pixel, 4 = every 4th pixel)
 */
export function kMeansCluster(
  imageData: Uint8ClampedArray,
  width: number,
  height: number,
  k: number,
  maxIterations: number = 20,
  sampleRate: number = 2,
  rugMask?: Uint8Array | null,
  fringeMask?: Uint8Array | null
): { clusters: ColorCluster[]; assignments: Int32Array } {
  // Step 1: Convert foreground rug pixels to LAB, with downsampling
  const totalPixels = width * height;
  const pixels: PixelLab[] = [];

  for (let i = 0; i < totalPixels; i += sampleRate) {
    if (rugMask && rugMask[i] === 0) continue;
    if (fringeMask && fringeMask[i] === 1) continue;

    const offset = i * 4;
    const r = imageData[offset];
    const g = imageData[offset + 1];
    const b = imageData[offset + 2];
    const a = imageData[offset + 3];

    // Skip fully transparent pixels
    if (a < 10) continue;

    const lab = rgbToLab(r, g, b);
    pixels.push({ L: lab.L, a: lab.a, b: lab.b, origIndex: i });
  }

  if (pixels.length === 0 || k <= 0) {
    const empty = new Int32Array(totalPixels);
    empty.fill(-1);
    return { clusters: [], assignments: empty };
  }

  k = Math.min(k, pixels.length);

  // Step 2: K-Means++ initialisation
  const centroids = kMeansPlusPlusInit(pixels, k);
  const assignments = new Int32Array(pixels.length);

  // Step 3: Iterate
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;

    // Assign each pixel to nearest centroid
    for (let i = 0; i < pixels.length; i++) {
      let minDist = Infinity;
      let bestCluster = 0;
      const px = pixels[i];
      const pxLab: LABColor = { L: px.L, a: px.a, b: px.b };

      for (let c = 0; c < centroids.length; c++) {
        const d = deltaE76(pxLab, centroids[c]);
        if (d < minDist) {
          minDist = d;
          bestCluster = c;
        }
      }

      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    if (!changed) break;

    // Recompute centroids
    const sumL = new Float64Array(k);
    const sumA = new Float64Array(k);
    const sumB = new Float64Array(k);
    const count = new Int32Array(k);

    for (let i = 0; i < pixels.length; i++) {
      const c = assignments[i];
      sumL[c] += pixels[i].L;
      sumA[c] += pixels[i].a;
      sumB[c] += pixels[i].b;
      count[c]++;
    }

    for (let c = 0; c < k; c++) {
      if (count[c] > 0) {
        centroids[c] = {
          L: sumL[c] / count[c],
          a: sumA[c] / count[c],
          b: sumB[c] / count[c],
        };
      }
    }
  }

  // Step 4: Build full-resolution assignment map
  const fullAssignments = new Int32Array(totalPixels);
  fullAssignments.fill(-1);

  // Assign sampled pixels
  for (let i = 0; i < pixels.length; i++) {
    fullAssignments[pixels[i].origIndex] = assignments[i];
  }

  // Fill in unassigned foreground pixels (background & fringe threads stay -1)
  for (let i = 0; i < totalPixels; i++) {
    if ((rugMask && rugMask[i] === 0) || (fringeMask && fringeMask[i] === 1)) {
      fullAssignments[i] = -1;
      continue;
    }
    if (fullAssignments[i] === -1) {
      const offset = i * 4;
      const a = imageData[offset + 3];
      if (a < 10) {
        fullAssignments[i] = -1;
        continue;
      }
      const lab = rgbToLab(imageData[offset], imageData[offset + 1], imageData[offset + 2]);
      let minDist = Infinity;
      let bestCluster = 0;
      for (let c = 0; c < centroids.length; c++) {
        const d = deltaE76(lab, centroids[c]);
        if (d < minDist) {
          minDist = d;
          bestCluster = c;
        }
      }
      fullAssignments[i] = bestCluster;
    }
  }

  // Step 5: Count pixels per cluster (only foreground rug pixels)
  const clusterCounts = new Int32Array(k);
  let foregroundTotal = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (fullAssignments[i] >= 0 && fullAssignments[i] < k) {
      clusterCounts[fullAssignments[i]]++;
      foregroundTotal++;
    }
  }
  const pctDenom = Math.max(1, foregroundTotal);

  // Step 6: Build cluster data
  const clusters: ColorCluster[] = [];
  for (let c = 0; c < k; c++) {
    const rgb = labToRgb(centroids[c].L, centroids[c].a, centroids[c].b);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    clusters.push({
      id: c,
      centroid: centroids[c],
      rgb,
      hex,
      pixelCount: clusterCounts[c],
      percentage: (clusterCounts[c] / pctDenom) * 100,
      originalHex: hex,
      originalRgb: { ...rgb },
    });
  }

  // Sort by percentage descending
  clusters.sort((a, b) => b.percentage - a.percentage);

  // Re-map assignment ids to match sorted order (preserve -1 for background)
  const idMap = new Map<number, number>();
  clusters.forEach((cluster, newId) => {
    idMap.set(cluster.id, newId);
    cluster.id = newId;
  });

  for (let i = 0; i < totalPixels; i++) {
    if (fullAssignments[i] < 0) continue;
    fullAssignments[i] = idMap.get(fullAssignments[i]) ?? 0;
  }

  return { clusters, assignments: fullAssignments };
}

/**
 * Merge clusters whose centroids are closer than mergeThreshold (ΔE).
 */
export function mergeSimilarClusters(
  clusters: ColorCluster[],
  assignments: Int32Array,
  mergeThreshold: number = 11.5
): { clusters: ColorCluster[]; assignments: Int32Array } {
  const merged = [...clusters];
  const mergeMap = new Map<number, number>(); // oldId → newId
  const minHueCos = Math.cos((28 * Math.PI) / 180);

  for (let i = 0; i < merged.length; i++) {
    for (let j = i + 1; j < merged.length; j++) {
      const c1 = merged[i].centroid;
      const c2 = merged[j].centroid;

      // Allow shading/abrash within the same dye, but block merging large lightness gaps
      if (Math.abs(c1.L - c2.L) > 26) continue;

      // Never merge distinct saturated hues (e.g. gold vs rust, teal vs navy)
      const chroma1 = Math.hypot(c1.a, c1.b);
      const chroma2 = Math.hypot(c2.a, c2.b);
      if (chroma1 > 12 && chroma2 > 12) {
        const cosAngle = (c1.a * c2.a + c1.b * c2.b) / (chroma1 * chroma2);
        if (cosAngle < minHueCos) continue;
      }

      // Weight lightness (L) lower than chromaticity (a, b) so shaded/abrash
      // variations of the same wool dye merge together cleanly.
      const dL = (c1.L - c2.L) * 0.5;
      const da = c1.a - c2.a;
      const db = c1.b - c2.b;
      const dist = Math.sqrt(dL * dL + da * da + db * db);
      if (dist < mergeThreshold) {
        // Merge j into i
        merged[i].pixelCount += merged[j].pixelCount;
        merged[i].percentage += merged[j].percentage;

        // Weighted average centroid
        const totalPx = merged[i].pixelCount;
        const wi = (merged[i].pixelCount - merged[j].pixelCount) / totalPx;
        const wj = merged[j].pixelCount / totalPx;
        merged[i].centroid = {
          L: merged[i].centroid.L * wi + merged[j].centroid.L * wj,
          a: merged[i].centroid.a * wi + merged[j].centroid.a * wj,
          b: merged[i].centroid.b * wi + merged[j].centroid.b * wj,
        };

        const rgb = labToRgb(merged[i].centroid.L, merged[i].centroid.a, merged[i].centroid.b);
        merged[i].rgb = rgb;
        merged[i].hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        merged[i].originalRgb = { ...rgb };
        merged[i].originalHex = merged[i].hex;

        mergeMap.set(merged[j].id, merged[i].id);
        merged.splice(j, 1);
        j--;
      }
    }
  }

  // Absorb tiny edge-blend / weave-noise clusters (< 0.35%) into their nearest neighbour
  for (let j = merged.length - 1; j >= 0 && merged.length > 2; j--) {
    if (merged[j].percentage >= 0.35) continue;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < merged.length; i++) {
      if (i === j) continue;
      const d = deltaE76(merged[j].centroid, merged[i].centroid);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      merged[bestIdx].pixelCount += merged[j].pixelCount;
      merged[bestIdx].percentage += merged[j].percentage;
      mergeMap.set(merged[j].id, merged[bestIdx].id);
      merged.splice(j, 1);
    }
  }

  // Update assignments
  if (mergeMap.size > 0) {
    const newAssignments = new Int32Array(assignments.length);
    // Build final id re-index
    const finalIdMap = new Map<number, number>();
    merged.forEach((c, idx) => {
      finalIdMap.set(c.id, idx);
      c.id = idx;
    });

    for (let i = 0; i < assignments.length; i++) {
      let id = assignments[i];
      if (id < 0) {
        newAssignments[i] = -1;
        continue;
      }
      while (mergeMap.has(id)) id = mergeMap.get(id)!;
      newAssignments[i] = finalIdMap.get(id) ?? 0;
    }

    return { clusters: merged, assignments: newAssignments };
  }

  return { clusters: merged, assignments };
}

