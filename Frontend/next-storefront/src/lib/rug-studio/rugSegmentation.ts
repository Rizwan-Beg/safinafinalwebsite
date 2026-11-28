/**
 * SAFINA RUG STUDIO — Advanced Multi-Cue Rug Foreground Segmentation
 *
 * Isolates the rug from its surrounding background using:
 * 1. Working-resolution downsampling for fast, interactive performance
 * 2. Perceptual CIELAB colour + Sobel edge magnitude + local texture variance
 * 3. Border-seeded vs center-seeded foreground/background LAB models
 * 4. Edge- & texture-gated Dijkstra/geodesic flood-fill from image borders
 * 5. 2-pass GrabCut-style boundary refinement
 * 6. Enclosed hole filling (preserves light/white motifs inside the rug)
 * 7. Largest-connected-component filtering + soft edge feathering
 */

import { rgbToLab, deltaE76, type LABColor } from './colorSpace';

export interface RugSegmentationResult {
  /** Binary foreground mask: 1 = rug, 0 = background */
  rugMask: Uint8Array;
  /** Smooth alpha mask [0..1] for anti-aliased detached background edges */
  rugAlphaMask: Float32Array;
}

function buildDiverseSeeds(labs: LABColor[], maxSeeds: number, minDist: number): LABColor[] {
  const seeds: LABColor[] = [];
  for (let i = 0; i < labs.length; i++) {
    const lab = labs[i];
    if (!seeds.some((s) => deltaE76(s, lab) < minDist)) {
      seeds.push(lab);
      if (seeds.length >= maxSeeds) break;
    }
  }
  return seeds;
}

function minLabDist(lab: LABColor, seeds: LABColor[]): number {
  let min = Infinity;
  for (let i = 0; i < seeds.length; i++) {
    const d = deltaE76(lab, seeds[i]);
    if (d < min) min = d;
  }
  return min;
}

/**
 * Segment the rug foreground from the surrounding background.
 */
export function segmentRugFromBackground(
  imageData: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  return segmentRugAdvanced(imageData, width, height).rugMask;
}

export function segmentRugAdvanced(
  imageData: Uint8ClampedArray,
  width: number,
  height: number
): RugSegmentationResult {
  const total = width * height;
  if (width < 8 || height < 8) {
    return {
      rugMask: new Uint8Array(total).fill(1),
      rugAlphaMask: new Float32Array(total).fill(1),
    };
  }

  // Work on a downsampled grid (max 360px) for fast multi-pass segmentation
  const maxWorkDim = 360;
  const scale = Math.min(1, maxWorkDim / Math.max(width, height));
  const wW = Math.max(16, Math.round(width * scale));
  const wH = Math.max(16, Math.round(height * scale));
  const wTotal = wW * wH;

  const wL = new Float32Array(wTotal);
  const wA = new Float32Array(wTotal);
  const wB = new Float32Array(wTotal);
  const wAlpha = new Uint8Array(wTotal);

  for (let wy = 0; wy < wH; wy++) {
    const sy = Math.min(height - 1, Math.floor((wy / wH) * height));
    for (let wx = 0; wx < wW; wx++) {
      const sx = Math.min(width - 1, Math.floor((wx / wW) * width));
      const sOff = (sy * width + sx) * 4;
      const wIdx = wy * wW + wx;
      wAlpha[wIdx] = imageData[sOff + 3];
      const lab = rgbToLab(imageData[sOff], imageData[sOff + 1], imageData[sOff + 2]);
      wL[wIdx] = lab.L;
      wA[wIdx] = lab.a;
      wB[wIdx] = lab.b;
    }
  }

  // 1. Compute Sobel edge magnitude & 3x3 local luminance/chroma texture variance
  const edgeMag = new Float32Array(wTotal);
  const textureVar = new Float32Array(wTotal);

  for (let y = 1; y < wH - 1; y++) {
    for (let x = 1; x < wW - 1; x++) {
      const idx = y * wW + x;
      // Sobel on L + chromaticity
      const gxL =
        -wL[(y - 1) * wW + (x - 1)] + wL[(y - 1) * wW + (x + 1)]
        - 2 * wL[y * wW + (x - 1)] + 2 * wL[y * wW + (x + 1)]
        - wL[(y + 1) * wW + (x - 1)] + wL[(y + 1) * wW + (x + 1)];
      const gyL =
        -wL[(y - 1) * wW + (x - 1)] - 2 * wL[(y - 1) * wW + x] - wL[(y - 1) * wW + (x + 1)]
        + wL[(y + 1) * wW + (x - 1)] + 2 * wL[(y + 1) * wW + x] + wL[(y + 1) * wW + (x + 1)];

      const gxA = wA[y * wW + (x + 1)] - wA[y * wW + (x - 1)];
      const gyA = wA[(y + 1) * wW + x] - wA[(y - 1) * wW + x];
      const gxB = wB[y * wW + (x + 1)] - wB[y * wW + (x - 1)];
      const gyB = wB[(y + 1) * wW + x] - wB[(y - 1) * wW + x];

      edgeMag[idx] = Math.sqrt(gxL * gxL + gyL * gyL) * 0.35 + Math.sqrt(gxA * gxA + gyA * gyA + gxB * gxB + gyB * gyB);

      // Local 3x3 variance in L
      let sum = 0;
      let sumSq = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const v = wL[(y + dy) * wW + (x + dx)];
          sum += v;
          sumSq += v * v;
        }
      }
      const mean = sum / 9;
      textureVar[idx] = Math.sqrt(Math.max(0, sumSq / 9 - mean * mean));
    }
  }

  // 2. Sample border background seeds and center foreground seeds
  const borderMargin = Math.max(2, Math.round(Math.min(wW, wH) * 0.05));
  const borderSamples: LABColor[] = [];
  for (let y = 0; y < wH; y++) {
    for (let x = 0; x < wW; x++) {
      if (x < borderMargin || x >= wW - borderMargin || y < borderMargin || y >= wH - borderMargin) {
        const idx = y * wW + x;
        if (wAlpha[idx] >= 10) {
          borderSamples.push({ L: wL[idx], a: wA[idx], b: wB[idx] });
        }
      }
    }
  }
  const bgSeeds = buildDiverseSeeds(borderSamples, 14, 8);

  const centerSamples: LABColor[] = [];
  const cx0 = Math.floor(wW * 0.3);
  const cx1 = Math.ceil(wW * 0.7);
  const cy0 = Math.floor(wH * 0.3);
  const cy1 = Math.ceil(wH * 0.7);
  for (let y = cy0; y < cy1; y += 2) {
    for (let x = cx0; x < cx1; x += 2) {
      const idx = y * wW + x;
      if (wAlpha[idx] >= 10) {
        centerSamples.push({ L: wL[idx], a: wA[idx], b: wB[idx] });
      }
    }
  }
  const fgSeeds = buildDiverseSeeds(centerSamples, 10, 10);

  // 3. Bucketed geodesic flood-fill from image borders (stops at edges & woven texture)
  // Cost [0..255] quantized for O(N) Dial's bucket queue
  const MAX_COST = 240;
  const dist = new Int32Array(wTotal).fill(999999);
  const buckets: number[][] = Array.from({ length: MAX_COST + 1 }, () => []);

  for (let x = 0; x < wW; x++) {
    for (const y of [0, wH - 1]) {
      const idx = y * wW + x;
      dist[idx] = 0;
      buckets[0].push(idx);
    }
  }
  for (let y = 1; y < wH - 1; y++) {
    for (const x of [0, wW - 1]) {
      const idx = y * wW + x;
      dist[idx] = 0;
      buckets[0].push(idx);
    }
  }

  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];
  const COST_THRESHOLD = 135;

  for (let c = 0; c <= COST_THRESHOLD; c++) {
    const bucket = buckets[c];
    for (let bi = 0; bi < bucket.length; bi++) {
      const curr = bucket[bi];
      if (dist[curr] < c) continue;

      const cx = curr % wW;
      const cy = (curr - cx) / wW;
      const currLab: LABColor = { L: wL[curr], a: wA[curr], b: wB[curr] };

      for (let d = 0; d < 4; d++) {
        const nx = cx + dx4[d];
        const ny = cy + dy4[d];
        if (nx < 0 || nx >= wW || ny < 0 || ny >= wH) continue;
        const nIdx = ny * wW + nx;

        if (wAlpha[nIdx] < 10) {
          if (c < dist[nIdx]) {
            dist[nIdx] = c;
            buckets[c].push(nIdx);
          }
          continue;
        }

        const nLab: LABColor = { L: wL[nIdx], a: wA[nIdx], b: wB[nIdx] };
        const neighborDelta = deltaE76(currLab, nLab);
        const bgDist = minLabDist(nLab, bgSeeds);
        const fgDist = fgSeeds.length > 0 ? minLabDist(nLab, fgSeeds) : 50;

        // Step penalty combines: edge barrier + texture barrier + colour dissimilarity to bg
        const edgePenalty = edgeMag[nIdx] * 0.9;
        const texPenalty = Math.max(0, textureVar[nIdx] - 4.0) * 1.6;
        const bgPenalty = Math.max(0, bgDist - 12) * 1.4;
        const fgBias = fgDist + 6 < bgDist ? 24 : 0;

        const stepCost = Math.max(1, Math.round(neighborDelta * 0.65 + edgePenalty + texPenalty + bgPenalty * 0.35 + fgBias));
        const nextCost = c + stepCost;

        if (nextCost <= COST_THRESHOLD && nextCost < dist[nIdx]) {
          dist[nIdx] = nextCost;
          buckets[nextCost].push(nIdx);
        }
      }
    }
  }

  const workMask = new Uint8Array(wTotal);
  for (let i = 0; i < wTotal; i++) {
    if (wAlpha[i] < 10 || dist[i] <= COST_THRESHOLD) {
      workMask[i] = 0;
    } else {
      workMask[i] = 1;
    }
  }

  // 4. 2-pass GrabCut-style boundary refinement using true fg/bg palettes
  for (let pass = 0; pass < 2; pass++) {
    const fgS: LABColor[] = [];
    const bgS: LABColor[] = [];
    for (let i = 0; i < wTotal; i += 4) {
      if (wAlpha[i] < 10) continue;
      const lab = { L: wL[i], a: wA[i], b: wB[i] };
      if (workMask[i] === 1 && fgS.length < 150) fgS.push(lab);
      else if (workMask[i] === 0 && bgS.length < 150) bgS.push(lab);
    }
    const fgPalette = buildDiverseSeeds(fgS, 12, 8);
    const bgPalette = buildDiverseSeeds(bgS, 10, 8);
    if (fgPalette.length === 0 || bgPalette.length === 0) break;

    const nextMask = new Uint8Array(workMask);
    for (let y = 1; y < wH - 1; y++) {
      for (let x = 1; x < wW - 1; x++) {
        const idx = y * wW + x;
        if (wAlpha[idx] < 10) {
          nextMask[idx] = 0;
          continue;
        }
        // Only refine near the boundary (pixels with at least one opposite neighbor)
        const m = workMask[idx];
        const hasDiffNeighbor =
          workMask[idx - 1] !== m ||
          workMask[idx + 1] !== m ||
          workMask[idx - wW] !== m ||
          workMask[idx + wW] !== m;
        if (!hasDiffNeighbor) continue;

        const lab = { L: wL[idx], a: wA[idx], b: wB[idx] };
        const dFg = minLabDist(lab, fgPalette);
        const dBg = minLabDist(lab, bgPalette);

        // Majority vote of 3x3 neighborhood + colour likelihood
        let fgNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            fgNeighbors += workMask[(y + dy) * wW + (x + dx)];
          }
        }
        if (dFg + 3 < dBg && fgNeighbors >= 3) nextMask[idx] = 1;
        else if (dBg + 5 < dFg && fgNeighbors <= 5) nextMask[idx] = 0;
      }
    }
    workMask.set(nextMask);
  }

  // 5. Fill enclosed interior holes (preserve white/cream patterns inside the rug)
  const bgReachable = new Uint8Array(wTotal);
  const holeQueue = new Int32Array(wTotal);
  let hHead = 0;
  let hTail = 0;
  for (let x = 0; x < wW; x++) {
    for (const y of [0, wH - 1]) {
      const idx = y * wW + x;
      if (workMask[idx] === 0 && !bgReachable[idx]) {
        bgReachable[idx] = 1;
        holeQueue[hTail++] = idx;
      }
    }
  }
  for (let y = 0; y < wH; y++) {
    for (const x of [0, wW - 1]) {
      const idx = y * wW + x;
      if (workMask[idx] === 0 && !bgReachable[idx]) {
        bgReachable[idx] = 1;
        holeQueue[hTail++] = idx;
      }
    }
  }
  while (hHead < hTail) {
    const curr = holeQueue[hHead++];
    const cx = curr % wW;
    const cy = (curr - cx) / wW;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx4[d];
      const ny = cy + dy4[d];
      if (nx < 0 || nx >= wW || ny < 0 || ny >= wH) continue;
      const nIdx = ny * wW + nx;
      if (!bgReachable[nIdx] && workMask[nIdx] === 0) {
        bgReachable[nIdx] = 1;
        holeQueue[hTail++] = nIdx;
      }
    }
  }
  for (let i = 0; i < wTotal; i++) {
    if (workMask[i] === 0 && !bgReachable[i] && wAlpha[i] >= 10) {
      workMask[i] = 1;
    }
  }

  // 6. Keep largest connected foreground component (eliminates stray background specks)
  const compLabel = new Int32Array(wTotal).fill(-1);
  const compSizes: number[] = [];
  const compQueue = new Int32Array(wTotal);
  for (let i = 0; i < wTotal; i++) {
    if (workMask[i] !== 1 || compLabel[i] !== -1) continue;
    const label = compSizes.length;
    let size = 0;
    let qH = 0;
    let qT = 0;
    compLabel[i] = label;
    compQueue[qT++] = i;
    while (qH < qT) {
      const curr = compQueue[qH++];
      size++;
      const cx = curr % wW;
      const cy = (curr - cx) / wW;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx4[d];
        const ny = cy + dy4[d];
        if (nx < 0 || nx >= wW || ny < 0 || ny >= wH) continue;
        const nIdx = ny * wW + nx;
        if (workMask[nIdx] === 1 && compLabel[nIdx] === -1) {
          compLabel[nIdx] = label;
          compQueue[qT++] = nIdx;
        }
      }
    }
    compSizes.push(size);
  }

  if (compSizes.length > 0) {
    let largestLabel = 0;
    for (let l = 1; l < compSizes.length; l++) {
      if (compSizes[l] > compSizes[largestLabel]) largestLabel = l;
    }
    const minKeepSize = compSizes[largestLabel] * 0.08;
    let fgTotal = 0;
    for (let i = 0; i < wTotal; i++) {
      if (workMask[i] === 1 && compSizes[compLabel[i]] >= minKeepSize) {
        fgTotal++;
      } else {
        workMask[i] = 0;
      }
    }
    // Safety fallback for full-bleed rug close-ups (< 10% foreground)
    if (fgTotal < wTotal * 0.1) {
      workMask.fill(1);
    }
  } else {
    workMask.fill(1);
  }

  // 7. Upscale to full image resolution with soft alpha feathering
  const rugMask = new Uint8Array(total);
  const rugAlphaMask = new Float32Array(total);

  for (let y = 0; y < height; y++) {
    const wyF = (y / height) * (wH - 1);
    const wy0 = Math.floor(wyF);
    const wy1 = Math.min(wH - 1, wy0 + 1);
    const ty = wyF - wy0;

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (imageData[idx * 4 + 3] < 10) {
        rugMask[idx] = 0;
        rugAlphaMask[idx] = 0;
        continue;
      }

      const wxF = (x / width) * (wW - 1);
      const wx0 = Math.floor(wxF);
      const wx1 = Math.min(wW - 1, wx0 + 1);
      const tx = wxF - wx0;

      const m00 = workMask[wy0 * wW + wx0];
      const m10 = workMask[wy0 * wW + wx1];
      const m01 = workMask[wy1 * wW + wx0];
      const m11 = workMask[wy1 * wW + wx1];

      const alpha =
        m00 * (1 - tx) * (1 - ty) +
        m10 * tx * (1 - ty) +
        m01 * (1 - tx) * ty +
        m11 * tx * ty;

      rugAlphaMask[idx] = alpha;
      rugMask[idx] = alpha >= 0.5 ? 1 : 0;
    }
  }

  return { rugMask, rugAlphaMask };
}

/**
 * Detect top and bottom fringe threads/tassels extending beyond the solid woven rug body
 * so they are excluded from rug colour clustering and colour replacement.
 */
export function detectRugFringeMask(
  imageData: Uint8ClampedArray,
  width: number,
  height: number,
  rugMask: Uint8Array
): Uint8Array {
  const total = width * height;
  const fringeMask = new Uint8Array(total);

  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rugMask[y * width + x] === 1) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const rugW = maxX - minX + 1;
  const rugH = maxY - minY + 1;
  if (rugW < 20 || rugH < 20) return fringeMask;

  // Measure horizontal foreground occupancy per row
  const rowOccupancy = new Float32Array(height);
  for (let y = minY; y <= maxY; y++) {
    let count = 0;
    for (let x = minX; x <= maxX; x++) {
      if (rugMask[y * width + x] === 1) count++;
    }
    rowOccupancy[y] = count / rugW;
  }

  // Locate solid woven rug body top/bottom edges (3 consecutive dense rows >= 0.85)
  let bodyTop = minY;
  for (let y = minY; y <= Math.min(maxY, minY + Math.round(rugH * 0.12)); y++) {
    if (
      rowOccupancy[y] >= 0.85 &&
      (y + 1 > maxY || rowOccupancy[y + 1] >= 0.85) &&
      (y + 2 > maxY || rowOccupancy[y + 2] >= 0.85)
    ) {
      bodyTop = y;
      break;
    }
  }

  let bodyBottom = maxY;
  for (let y = maxY; y >= Math.max(minY, maxY - Math.round(rugH * 0.12)); y--) {
    if (
      rowOccupancy[y] >= 0.85 &&
      (y - 1 < minY || rowOccupancy[y - 1] >= 0.85) &&
      (y - 2 < minY || rowOccupancy[y - 2] >= 0.85)
    ) {
      bodyBottom = y;
      break;
    }
  }

  const maxFringeDepth = Math.max(4, Math.round(rugH * 0.08));
  const markFringeBand = (startY: number, endY: number) => {
    for (let y = startY; y <= endY; y++) {
      if (rowOccupancy[y] >= 0.92) continue;
      for (let x = minX; x <= maxX; x++) {
        const idx = y * width + x;
        if (rugMask[idx] !== 1) continue;
        const off = idx * 4;
        const lab = rgbToLab(imageData[off], imageData[off + 1], imageData[off + 2]);
        const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
        if (chroma < 30) {
          fringeMask[idx] = 1;
        }
      }
    }
  };

  if (bodyTop > minY && bodyTop - minY <= maxFringeDepth) {
    markFringeBand(minY, bodyTop - 1);
  }
  if (maxY > bodyBottom && maxY - bodyBottom <= maxFringeDepth) {
    markFringeBand(bodyBottom + 1, maxY);
  }

  return fringeMask;
}
