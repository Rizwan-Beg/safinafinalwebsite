import { segmentRugAdvanced } from "@/lib/rug-studio/rugSegmentation";

const MAX_CUTOUT_DIM = 1400;

/**
 * Loads an HTMLImageElement with CORS enabled, falling back to the internal
 * image proxy when external CDNs block cross-origin canvas pixel reads.
 */
export function loadCorsImage(url: string): Promise<HTMLImageElement> {
  const attempt = (src: string, withCors: boolean) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (withCors) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
      img.src = src;
      if (img.complete && img.naturalWidth > 0) resolve(img);
    });

  const isExternal =
    typeof window !== "undefined" &&
    /^https?:\/\//i.test(url) &&
    !url.startsWith(window.location.origin);

  if (!isExternal) {
    return attempt(url, false);
  }

  return attempt(url, true).catch(() =>
    attempt(`/api/rug-studio/image-proxy?url=${encodeURIComponent(url)}`, false)
  );
}

function hasBorderTransparency(data: Uint8ClampedArray, w: number, h: number): boolean {
  let borderSamples = 0;
  let transparentBorder = 0;
  const stepX = Math.max(1, Math.floor(w / 40));
  const stepY = Math.max(1, Math.floor(h / 40));

  for (let x = 0; x < w; x += stepX) {
    borderSamples += 2;
    if (data[(x) * 4 + 3] < 240) transparentBorder++;
    if (data[((h - 1) * w + x) * 4 + 3] < 240) transparentBorder++;
  }
  for (let y = 0; y < h; y += stepY) {
    borderSamples += 2;
    if (data[(y * w) * 4 + 3] < 240) transparentBorder++;
    if (data[(y * w + (w - 1)) * 4 + 3] < 240) transparentBorder++;
  }

  return borderSamples > 0 && transparentBorder / borderSamples >= 0.05;
}

/**
 * Strips solid/white/studio backgrounds from a rug image using multi-cue
 * foreground segmentation, then crops tightly to the rug bounds so perspective
 * floor placement maps edge-to-edge without blank margins.
 */
export function extractRugCutoutCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_CUTOUT_DIM / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, w, h);
  } catch {
    // Tainted canvas fallback: return as-is without crashing WebGL upload
    return canvas;
  }

  const data = imageData.data;

  // Skip segmentation if the image already has a transparent background (e.g. rug_transparent.png)
  if (!hasBorderTransparency(data, w, h)) {
    const { rugAlphaMask } = segmentRugAdvanced(data, w, h);
    for (let i = 0; i < w * h; i++) {
      data[i * 4 + 3] = Math.round(data[i * 4 + 3] * rugAlphaMask[i]);
    }
    ctx.putImageData(imageData, 0, 0);
  }

  // Tightly crop to non-transparent rug bounds so floor dimensions match the actual rug
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 15) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX - minX >= 16 && maxY - minY >= 16) {
    const pad = 2;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

    if (cw < w - 4 || ch < h - 4) {
      const cropped = document.createElement("canvas");
      cropped.width = cw;
      cropped.height = ch;
      const cctx = cropped.getContext("2d");
      if (cctx) {
        cctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
        return cropped;
      }
    }
  }

  return canvas;
}

