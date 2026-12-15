/**
 * SAFINA RUG STUDIO — Export Utilities
 * 
 * High-resolution export (PNG/JPEG) from original image + accumulated mappings.
 * PDF colour specification export.
 */

import { type ColorCluster } from './kMeansClustering';
import { type ColorMapping, type FringeConfig, applyColorRemapping } from './colorRemapping';
import type { RemapOptions } from './colorRemapping';
import { rgbToLab, deltaE76 } from './colorSpace';
import { type RugDimensionsSpec, formatRugDimensions } from './rugDimensions';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHex(hex: unknown, fallback = '#cccccc'): string {
  const s = String(hex ?? '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

/**
 * Render the final recoloured image at FULL original resolution.
 * This applies all accumulated colour mappings to the original image data —
 * never silently reducing export resolution to the preview resolution.
 */
function upscaleBinaryMask(
  previewMask: Uint8Array,
  pW: number,
  pH: number,
  fullW: number,
  fullH: number
): Uint8Array {
  const fullMask = new Uint8Array(fullW * fullH);
  for (let fy = 0; fy < fullH; fy++) {
    const py = Math.min(pH - 1, Math.floor((fy / fullH) * pH));
    for (let fx = 0; fx < fullW; fx++) {
      const px = Math.min(pW - 1, Math.floor((fx / fullW) * pW));
      fullMask[fy * fullW + fx] = previewMask[py * pW + px];
    }
  }
  return fullMask;
}

function upscaleFloatMask(
  previewMask: Float32Array,
  pW: number,
  pH: number,
  fullW: number,
  fullH: number
): Float32Array {
  const fullMask = new Float32Array(fullW * fullH);
  for (let fy = 0; fy < fullH; fy++) {
    const py = Math.min(pH - 1, Math.floor((fy / fullH) * pH));
    for (let fx = 0; fx < fullW; fx++) {
      const px = Math.min(pW - 1, Math.floor((fx / fullW) * pW));
      fullMask[fy * fullW + fx] = previewMask[py * pW + px];
    }
  }
  return fullMask;
}

export function renderFullResolution(
  originalImage: HTMLImageElement | null,
  previewImageData: ImageData,
  clusters: ColorCluster[],
  previewAssignments: Int32Array,
  colorMappings: ColorMapping[],
  previewMaskOverrides: Map<number, Float32Array> | null,
  options: Partial<RemapOptions> = {},
  fringeConfig?: FringeConfig | null,
  previewRugMask?: Uint8Array | null,
  previewFringeMask?: Uint8Array | null,
  detachBackground?: boolean,
  previewRugAlphaMask?: Float32Array | null
): { fullOriginalData: ImageData; fullModifiedData: ImageData } {
  const fullW = originalImage?.naturalWidth || previewImageData.width;
  const fullH = originalImage?.naturalHeight || previewImageData.height;

  // Fast path: image was not downscaled for preview
  if (!originalImage || (fullW === previewImageData.width && fullH === previewImageData.height)) {
    const output = applyColorRemapping(
      previewImageData.data,
      previewImageData.width,
      previewImageData.height,
      clusters,
      previewAssignments,
      colorMappings,
      previewMaskOverrides,
      options,
      fringeConfig,
      previewRugMask,
      previewFringeMask,
      detachBackground,
      previewRugAlphaMask
    );
    return {
      fullOriginalData: previewImageData,
      fullModifiedData: new ImageData(new Uint8ClampedArray(output), previewImageData.width, previewImageData.height),
    };
  }

  // Full-res path: extract original pixels at full resolution
  const offscreen = document.createElement('canvas');
  offscreen.width = fullW;
  offscreen.height = fullH;
  const ctx = offscreen.getContext('2d')!;
  ctx.drawImage(originalImage, 0, 0, fullW, fullH);
  const fullOriginalData = ctx.getImageData(0, 0, fullW, fullH);
  const totalFullPixels = fullW * fullH;

  const fullRugMask = previewRugMask
    ? upscaleBinaryMask(previewRugMask, previewImageData.width, previewImageData.height, fullW, fullH)
    : null;
  const fullRugAlphaMask = previewRugAlphaMask
    ? upscaleFloatMask(previewRugAlphaMask, previewImageData.width, previewImageData.height, fullW, fullH)
    : null;
  const fullFringeMask = previewFringeMask
    ? upscaleBinaryMask(previewFringeMask, previewImageData.width, previewImageData.height, fullW, fullH)
    : null;

  // Assign each full-res foreground pixel to the nearest extracted cluster centroid in CIELAB
  const fullAssignments = new Int32Array(totalFullPixels);
  const pxData = fullOriginalData.data;
  for (let i = 0; i < totalFullPixels; i++) {
    if (fullRugMask && fullRugMask[i] === 0) {
      fullAssignments[i] = -1;
      continue;
    }
    const off = i * 4;
    if (pxData[off + 3] < 10) {
      fullAssignments[i] = -1;
      continue;
    }
    const lab = rgbToLab(pxData[off], pxData[off + 1], pxData[off + 2]);
    let minDist = Infinity;
    let bestCluster = 0;
    for (let c = 0; c < clusters.length; c++) {
      const d = deltaE76(lab, clusters[c].centroid);
      if (d < minDist) {
        minDist = d;
        bestCluster = clusters[c].id;
      }
    }
    fullAssignments[i] = bestCluster;
  }

  // Upscale any manual mask overrides from preview resolution to full resolution
  let fullMaskOverrides: Map<number, Float32Array> | null = null;
  if (previewMaskOverrides && previewMaskOverrides.size > 0) {
    fullMaskOverrides = new Map();
    const pW = previewImageData.width;
    const pH = previewImageData.height;
    previewMaskOverrides.forEach((pMask, clusterId) => {
      const fMask = new Float32Array(totalFullPixels);
      for (let fy = 0; fy < fullH; fy++) {
        const py = Math.min(pH - 1, Math.floor((fy / fullH) * pH));
        for (let fx = 0; fx < fullW; fx++) {
          const px = Math.min(pW - 1, Math.floor((fx / fullW) * pW));
          fMask[fy * fullW + fx] = pMask[py * pW + px];
        }
      }
      fullMaskOverrides!.set(clusterId, fMask);
    });
  }

  const output = applyColorRemapping(
    fullOriginalData.data,
    fullW,
    fullH,
    clusters,
    fullAssignments,
    colorMappings,
    fullMaskOverrides,
    options,
    fringeConfig,
    fullRugMask,
    fullFringeMask,
    detachBackground,
    fullRugAlphaMask
  );

  return {
    fullOriginalData,
    fullModifiedData: new ImageData(new Uint8ClampedArray(output), fullW, fullH),
  };
}

/**
 * Export the final image as a PNG or JPEG blob.
 */
export async function exportImage(
  imageData: ImageData,
  format: 'png' | 'jpeg' = 'png',
  quality: number = 0.95
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(imageData, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to create blob'));
      },
      `image/${format}`,
      quality
    );
  });
}

/**
 * Trigger a download of a Blob.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generate a colour specification PDF.
 * 
 * Uses an inline PDF generator (no jspdf dependency required).
 * Creates a simple but professional PDF with:
 * - Safina Carpets branding
 * - Date
 * - Original colour palette
 * - Modified colour palette
 * - HEX & RGB values
 */
export interface SpecExportMeta {
  variationName?: string;
  dimensions?: RugDimensionsSpec;
  materialPreference?: string;
}

export function generateColorSpecPDF(
  clusters: ColorCluster[],
  colorMappings: ColorMapping[],
  fileName: string,
  originalImageData: ImageData,
  finalImageData: ImageData,
  fringeConfig?: FringeConfig | null,
  meta?: SpecExportMeta
): void {
  // Build HTML-based printable specification
  const mappingLookup = new Map<number, ColorMapping>();
  colorMappings.forEach(m => mappingLookup.set(m.clusterId, m));

  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  });

  let swatchesHtml = '';
  clusters.forEach((cluster) => {
    const mapping = mappingLookup.get(cluster.id);
    const hasChange = !!mapping;
    const origHex = sanitizeHex(cluster.originalHex);
    const targetHex = mapping ? sanitizeHex(mapping.targetHex) : '';
    swatchesHtml += `
      <div style="display:flex;align-items:center;gap:16px;padding:12px 0;border-bottom:1px solid #eee;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="width:40px;height:40px;border-radius:4px;border:1px solid #ddd;background:${origHex};"></div>
          <div style="font-size:11px;">
            <div style="font-weight:500;">${escapeHtml(origHex.toUpperCase())}</div>
            <div style="color:#888;">RGB(${Number(cluster.originalRgb.r)}, ${Number(cluster.originalRgb.g)}, ${Number(cluster.originalRgb.b)})</div>
            <div style="color:#888;">${Number(cluster.percentage).toFixed(1)}%</div>
          </div>
        </div>
        ${hasChange ? `
          <div style="font-size:18px;color:#7A0C13;">→</div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:40px;height:40px;border-radius:4px;border:1px solid #ddd;background:${targetHex};"></div>
            <div style="font-size:11px;">
              ${mapping!.yarnShade ? `
                <div style="font-weight:600;">${escapeHtml(mapping!.yarnShade.name)} <span style="color:#7A0C13;">(${escapeHtml(mapping!.yarnShade.code)})</span></div>
                <div style="color:#666;">${escapeHtml(mapping!.yarnShade.material)} · ${escapeHtml(targetHex.toUpperCase())}</div>
              ` : `
                <div style="font-weight:500;">${escapeHtml(targetHex.toUpperCase())}</div>
                <div style="color:#888;">RGB(${Number(mapping!.targetRgb.r)}, ${Number(mapping!.targetRgb.g)}, ${Number(mapping!.targetRgb.b)})</div>
              `}
            </div>
          </div>
        ` : `
          <div style="font-size:11px;color:#999;font-style:italic;">No change</div>
        `}
      </div>
    `;
  });

  // Convert images to data URLs for the PDF
  const origCanvas = document.createElement('canvas');
  const thumbW = 300, thumbH = Math.round(300 * originalImageData.height / originalImageData.width);
  origCanvas.width = thumbW;
  origCanvas.height = thumbH;
  const origCtx = origCanvas.getContext('2d')!;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = originalImageData.width;
  tmpCanvas.height = originalImageData.height;
  tmpCanvas.getContext('2d')!.putImageData(originalImageData, 0, 0);
  origCtx.drawImage(tmpCanvas, 0, 0, thumbW, thumbH);
  const origDataUrl = origCanvas.toDataURL('image/jpeg', 0.85);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = thumbW;
  finalCanvas.height = thumbH;
  const finalCtx = finalCanvas.getContext('2d')!;
  const tmpCanvas2 = document.createElement('canvas');
  tmpCanvas2.width = finalImageData.width;
  tmpCanvas2.height = finalImageData.height;
  tmpCanvas2.getContext('2d')!.putImageData(finalImageData, 0, 0);
  finalCtx.drawImage(tmpCanvas2, 0, 0, thumbW, thumbH);
  const finalDataUrl = finalCanvas.toDataURL('image/jpeg', 0.85);

  const safeFileName = escapeHtml(fileName);
  const safeFringeHex = fringeConfig?.targetHex ? sanitizeHex(fringeConfig.targetHex) : '';
  const safeFringeOption = fringeConfig?.colorOption
    ? escapeHtml(fringeConfig.colorOption.charAt(0).toUpperCase() + fringeConfig.colorOption.slice(1))
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Colour Specification — ${safeFileName}</title>
      <style>
        @media print { body { margin: 0; } @page { size: A4; margin: 20mm; } }
        body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #222; max-width: 700px; margin: 0 auto; padding: 40px 20px; }
        h1 { font-family: Georgia, serif; font-weight: 400; color: #7A0C13; font-size: 28px; margin-bottom: 4px; }
        .subtitle { color: #888; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 32px; }
        .images { display: flex; gap: 20px; margin: 24px 0; }
        .images img { border: 1px solid #eee; border-radius: 4px; }
        .images .label { font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: #888; margin-top: 8px; }
        h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 2px; color: #7A0C13; border-bottom: 2px solid #7A0C13; padding-bottom: 8px; margin-top: 32px; }
        .footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid #eee; font-size: 10px; color: #aaa; text-align: center; }
      </style>
    </head>
    <body>
      <h1>Safina Rug Studio</h1>
      <div class="subtitle">Colour Specification Report</div>
      <div style="font-size:12px;color:#666;line-height:1.7;">
        <strong>File:</strong> ${safeFileName}<br>
        ${meta?.variationName ? `<strong>Variation:</strong> ${escapeHtml(meta.variationName)}<br>` : ''}
        ${meta?.dimensions ? `<strong>Rug Size:</strong> ${escapeHtml(formatRugDimensions(meta.dimensions))}<br>` : ''}
        ${meta?.materialPreference ? `<strong>Material:</strong> ${escapeHtml(meta.materialPreference)}<br>` : ''}
        <strong>Date:</strong> ${escapeHtml(dateStr)}<br>
        <strong>Image Resolution:</strong> ${Number(originalImageData.width)} × ${Number(originalImageData.height)}px<br>
        <strong>Colours Modified:</strong> ${colorMappings.length} of ${clusters.length}
      </div>
      <div class="images">
        <div>
          <img src="${origDataUrl}" width="${thumbW}" height="${thumbH}" />
          <div class="label">Original</div>
        </div>
        <div>
          <img src="${finalDataUrl}" width="${thumbW}" height="${thumbH}" />
          <div class="label">Customised</div>
        </div>
      </div>
      <h2>Colour Palette</h2>
      ${swatchesHtml}
      ${fringeConfig?.enabled && safeFringeHex ? `
        <h2>Fringe Customisation</h2>
        <div style="display:flex;align-items:center;gap:12px;padding:12px 0;">
          <div style="width:40px;height:40px;border-radius:4px;border:1px solid #ddd;background:${safeFringeHex};"></div>
          <div style="font-size:11px;">
            <div style="font-weight:500;">${safeFringeOption} (${escapeHtml(safeFringeHex.toUpperCase())})</div>
            <div style="color:#888;">Applied to isolated top/bottom fringe threads</div>
          </div>
        </div>
      ` : ''}
      <div class="footer">
        SAFINA CARPETS — Est. 1970 — Luxury Handmade Heritage Rugs<br>
        Generated by Safina Rug Studio
      </div>
    </body>
    </html>
  `;

  // Open in new window for printing
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 500);
  }
}

