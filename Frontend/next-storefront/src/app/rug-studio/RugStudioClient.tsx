"use client";

import React, { useCallback, useRef, useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRugStudioStore } from "@/lib/rug-studio/rugStudioStore";
import { kMeansCluster, mergeSimilarClusters } from "@/lib/rug-studio/kMeansClustering";
import { applyColorRemapping, createColorMapping, createYarnColorMapping } from "@/lib/rug-studio/colorRemapping";
import { renderFullResolution, exportImage, downloadBlob, generateColorSpecPDF } from "@/lib/rug-studio/exportRenderer";
import { rgbToHex, hexToRgb } from "@/lib/rug-studio/colorSpace";
import { formatRugDimensions } from "@/lib/rug-studio/rugDimensions";
import { segmentRugAdvanced, detectRugFringeMask } from "@/lib/rug-studio/rugSegmentation";
import {
  findClosestWoolShades,
  WOOL_YARN_SHADES,
  WOOL_COLOUR_FAMILIES,
  filterWoolShades,
  type WoolYarnShade,
} from "@/lib/rug-studio/woolYarnLibrary";
import RugSpecificationsPanel from "@/components/rug-studio/RugSpecificationsPanel";
import WoolYarnLibraryModal from "@/components/rug-studio/WoolYarnLibraryModal";
import VariationComparisonModal from "@/components/rug-studio/VariationComparisonModal";
import RequestQuoteModal from "@/components/rug-studio/RequestQuoteModal";
import {
  Upload, Palette, Paintbrush, Eraser, Pipette, Move,
  ZoomIn, ZoomOut, Undo2, Redo2, RotateCcw,
  FileText, SplitSquareHorizontal, Eye, ChevronLeft, ChevronRight,
  Loader2, Sun, Ruler, Plus, Copy, Trash2,
  Pencil, Check, Columns2, Send, BookOpen, ChevronDown, Scan
} from "lucide-react";

// ============================================================
// MAX PROCESSING RESOLUTION
// ============================================================
const MAX_PROCESS_WIDTH = 1200;
const MAX_PROCESS_HEIGHT = 1200;

function getProcessingDimensions(w: number, h: number) {
  if (w <= MAX_PROCESS_WIDTH && h <= MAX_PROCESS_HEIGHT) return { width: w, height: h, scale: 1 };
  const scale = Math.min(MAX_PROCESS_WIDTH / w, MAX_PROCESS_HEIGHT / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale), scale };
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function RugStudioClient() {
  const store = useRugStudioStore();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [colorPickerValue, setColorPickerValue] = useState("#ff0000");
  const [hexInputValue, setHexInputValue] = useState("#FF0000");
  const [rgbInput, setRgbInput] = useState({ r: 255, g: 0, b: 0 });
  const [leftPanelOpen, setLeftPanelOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [rightPanelOpen, setRightPanelOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [leftTab, setLeftTab] = useState<"palette" | "specs">("palette");
  const [showYarnLibrary, setShowYarnLibrary] = useState(false);
  const [showCustomHexFallback, setShowCustomHexFallback] = useState(false);
  const [inlineFamily, setInlineFamily] = useState<string>("All");
  const [inlineYarnSearch, setInlineYarnSearch] = useState("");
  const [showVariationCompare, setShowVariationCompare] = useState(false);

  const filteredInlineShades = useMemo(() => {
    return filterWoolShades({
      family: inlineFamily === "All" ? "All" : (inlineFamily as (typeof WOOL_COLOUR_FAMILIES)[number]),
      query: inlineYarnSearch,
      availableOnly: true,
    });
  }, [inlineFamily, inlineYarnSearch]);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [renamingVariationId, setRenamingVariationId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [isPanningActive, setIsPanningActive] = useState(false);

  // Brush state (draft buffers prevent full-image re-remapping on every mousemove)
  const isPainting = useRef(false);
  const lastPaintPos = useRef<{ x: number; y: number } | null>(null);
  const draftRugMaskRef = useRef<Uint8Array | null>(null);
  const draftRugAlphaRef = useRef<Float32Array | null>(null);
  const draftClusterMaskRef = useRef<{ clusterId: number; mask: Float32Array } | null>(null);

  // Pan state
  const isPanning = useRef(false);
  const panStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // ============================================================
  // PALETTE EXTRACTION
  // ============================================================
  const extractPalette = useCallback((
    imageData: ImageData,
    k: number,
    rugMask?: Uint8Array | null,
    fringeMask?: Uint8Array | null
  ) => {
    store.setProcessing(true, "Isolating rug & extracting colours…");

    // Use requestAnimationFrame to let the UI update before heavy processing
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          const activeMask = rugMask !== undefined ? rugMask : store.rugMask;
          const activeFringe = fringeMask !== undefined ? fringeMask : store.fringeMask;
          const { clusters, assignments } = kMeansCluster(
            imageData.data, imageData.width, imageData.height, k, 25, 2, activeMask, activeFringe
          );

          const merged = mergeSimilarClusters(clusters, assignments, 11.5);
          store.setClusters(merged.clusters, merged.assignments);
          store.setProcessing(false);
        } catch (err) {
          console.error("Palette extraction failed:", err);
          store.setProcessing(false);
        }
      }, 50);
    });
  }, [store]);

  // ============================================================
  // IMAGE UPLOAD
  // ============================================================
  const handleImageLoad = useCallback((file: File) => {
    if (!file.type.match(/image\/(png|jpe?g)/)) {
      alert("Please upload a PNG or JPEG image.");
      return;
    }

    store.setProcessing(true, "Loading image…");

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        // Create processing-resolution canvas
        const { width, height } = getProcessingDimensions(img.width, img.height);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);

        store.setOriginalImage(img, imageData, file.name);

        // Segment rug foreground & isolate top/bottom fringe threads before clustering
        const { rugMask, rugAlphaMask } = segmentRugAdvanced(imageData.data, width, height);
        const fringeMask = detectRugFringeMask(imageData.data, width, height, rugMask);
        store.setRugMask(rugMask, rugAlphaMask);
        store.setFringeMask(fringeMask);
        store.setProcessing(false);

        // Auto-extract palette from isolated rug body only (excluding background & fringes)
        extractPalette(imageData, store.numClusters, rugMask, fringeMask);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  }, [store, extractPalette]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleImageLoad(file);
  }, [handleImageLoad]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageLoad(file);
    e.target.value = "";
  }, [handleImageLoad]);

  const searchParams = useSearchParams();
  const queryImageUrl = searchParams.get("imageUrl");
  const rawName = searchParams.get("name") || "Custom Rug";
  const queryRugName = rawName.replace(/[<>]/g, "").trim().slice(0, 120) || "Custom Rug";

  // ============================================================
  // PRELOAD RUG IMAGE FROM URL QUERY (?imageUrl=...&name=...)
  // ============================================================
  useEffect(() => {
    if (!queryImageUrl) return;
    let cancelled = false;
    const rugName = queryRugName;

    const s = useRugStudioStore.getState();
    s.setProcessing(true, `Loading "${rugName}" into Studio…`);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const { width, height } = getProcessingDimensions(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);

      const current = useRugStudioStore.getState();
      current.setOriginalImage(img, imageData, `${rugName}.jpg`);
      const { rugMask, rugAlphaMask } = segmentRugAdvanced(imageData.data, width, height);
      const fringeMask = detectRugFringeMask(imageData.data, width, height, rugMask);
      current.setRugMask(rugMask, rugAlphaMask);
      current.setFringeMask(fringeMask);
      current.setProcessing(false);

      // Extract palette from isolated rug body
      current.setProcessing(true, "Isolating rug & extracting colours…");
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (cancelled) return;
          try {
            const { clusters, assignments } = kMeansCluster(
              imageData.data,
              imageData.width,
              imageData.height,
              current.numClusters,
              25,
              2,
              rugMask,
              fringeMask
            );
            const merged = mergeSimilarClusters(clusters, assignments, 11.5);
            useRugStudioStore.getState().setClusters(merged.clusters, merged.assignments);
          } catch (err) {
            console.error("Palette extraction failed:", err);
          } finally {
            useRugStudioStore.getState().setProcessing(false);
          }
        }, 50);
      });
    };
    img.onerror = () => {
      if (cancelled) return;
      useRugStudioStore.getState().setProcessing(false);
    };

    img.src =
      queryImageUrl.startsWith("/") && !queryImageUrl.startsWith("//")
        ? queryImageUrl
        : `/api/rug-studio/image-proxy?url=${encodeURIComponent(queryImageUrl)}`;

    return () => {
      cancelled = true;
    };
  }, [queryImageUrl, queryRugName]);

  // ============================================================
  // PREVIEW RENDERING
  // ============================================================
  useEffect(() => {
    if (!store.originalImageData || !store.assignments || store.clusters.length === 0) return;
    if (store.colorMappings.length === 0 && !store.fringeConfig.enabled && !store.detachBackground) {
      store.setPreviewImageData(store.originalImageData);
      return;
    }

    const output = applyColorRemapping(
      store.originalImageData.data,
      store.imageWidth,
      store.imageHeight,
      store.clusters,
      store.assignments,
      store.colorMappings,
      store.maskOverrides.size > 0 ? store.maskOverrides : null,
      store.remapOptions,
      store.fringeConfig,
      store.rugMask,
      store.fringeMask,
      store.detachBackground,
      store.rugAlphaMask
    );

    const preview = new ImageData(new Uint8ClampedArray(output), store.imageWidth, store.imageHeight);
    store.setPreviewImageData(preview);
  }, [store.colorMappings, store.maskOverrides, store.remapOptions, store.fringeConfig, store.rugMask, store.rugAlphaMask, store.detachBackground, store.fringeMask, store.originalImageData, store.assignments, store.clusters]);

  // ============================================================
  // CANVAS RENDERING
  // ============================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dataToRender = store.previewImageData || store.originalImageData;
    if (!dataToRender) return;

    canvas.width = store.imageWidth;
    canvas.height = store.imageHeight;

    if (store.showComparison) {
      // Split view
      const splitX = Math.round(store.imageWidth * store.comparisonPosition / 100);
      
      // Left side: original
      if (store.originalImageData) {
        ctx.putImageData(store.originalImageData, 0, 0, 0, 0, splitX, store.imageHeight);
      }
      // Right side: modified
      if (store.previewImageData) {
        ctx.putImageData(store.previewImageData, 0, 0, splitX, 0, store.imageWidth - splitX, store.imageHeight);
      }

      // Divider line
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, store.imageHeight);
      ctx.stroke();

      // Labels
      ctx.font = "bold 11px 'Libre Franklin', sans-serif";
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(8, 8, 60, 22);
      ctx.fillRect(splitX + 8, 8, 70, 22);
      ctx.fillStyle = "white";
      ctx.fillText("BEFORE", 14, 23);
      ctx.fillText("AFTER", splitX + 14, 23);
    } else {
      ctx.putImageData(dataToRender, 0, 0);
    }
  }, [store.previewImageData, store.originalImageData, store.showComparison, store.comparisonPosition, store.imageWidth, store.imageHeight]);

  // ============================================================
  // OVERLAY: selected cluster + rug mask + fringe mask highlights
  // ============================================================
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas || !store.imageWidth || !store.imageHeight) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = store.imageWidth;
    canvas.height = store.imageHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const showRugMask =
      store.showMaskOverlay || store.toolMode === "rug-add" || store.toolMode === "rug-remove";
    const hasClusterSelection = store.selectedClusterId !== null && store.assignments !== null;

    if (!showRugMask && !hasClusterSelection) return;

    const overlay = ctx.createImageData(store.imageWidth, store.imageHeight);
    const data = overlay.data;
    const total = store.imageWidth * store.imageHeight;
    const selectedId = store.selectedClusterId;

    for (let i = 0; i < total; i++) {
      const off = i * 4;
      if (showRugMask && store.rugMask && store.rugMask[i] === 0) {
        // Dimmed neutral tint over excluded background pixels
        data[off] = 15;
        data[off + 1] = 15;
        data[off + 2] = 20;
        data[off + 3] = 140;
      } else if (hasClusterSelection && store.assignments![i] === selectedId) {
        data[off] = 122;     // R — maroon highlight
        data[off + 1] = 12;  // G
        data[off + 2] = 19;  // B
        data[off + 3] = 60;  // A — semi-transparent
      } else {
        data[off + 3] = 0;
      }
    }
    ctx.putImageData(overlay, 0, 0);
  }, [
    store.selectedClusterId,
    store.assignments,
    store.rugMask,
    store.fringeMask,
    store.showMaskOverlay,
    store.toolMode,
    store.imageWidth,
    store.imageHeight,
  ]);

  // ============================================================
  // MOUSE/TOUCH HANDLERS
  // ============================================================
  const getCanvasCoords = useCallback((e: React.MouseEvent | React.PointerEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const x = Math.floor((clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((clientY - rect.top) * (canvas.height / rect.height));
    return { x, y };
  }, []);

  const paintSegment = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    const r = store.brushSize;
    const rSq = r * r;
    const w = store.imageWidth;
    const h = store.imageHeight;
    if (w <= 0 || h <= 0) return;

    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(1, Math.floor(r * 0.35));
    const steps = Math.max(1, Math.ceil(dist / step));

    const overlayCtx = overlayCanvasRef.current?.getContext("2d") || null;

    if (store.toolMode === "rug-add" || store.toolMode === "rug-remove") {
      const nextMask = draftRugMaskRef.current;
      const nextAlpha = draftRugAlphaRef.current;
      if (!nextMask || !nextAlpha) return;
      const isAdding = store.toolMode === "rug-add";

      for (let s = 0; s <= steps; s++) {
        const t = steps === 0 ? 0 : s / steps;
        const cx = Math.round(x0 + (x1 - x0) * t);
        const cy = Math.round(y0 + (y1 - y0) * t);
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (dx * dx + dy * dy > rSq) continue;
            const px = cx + dx;
            const py = cy + dy;
            if (px < 0 || px >= w || py < 0 || py >= h) continue;
            const pIdx = py * w + px;
            nextMask[pIdx] = isAdding ? 1 : 0;
            nextAlpha[pIdx] = isAdding ? 1.0 : 0.0;
          }
        }
        if (overlayCtx) {
          overlayCtx.save();
          if (isAdding) {
            overlayCtx.globalCompositeOperation = "destination-out";
            overlayCtx.fillStyle = "rgba(0,0,0,1)";
          } else {
            overlayCtx.fillStyle = "rgba(15,15,20,0.55)";
          }
          overlayCtx.beginPath();
          overlayCtx.arc(cx, cy, r, 0, Math.PI * 2);
          overlayCtx.fill();
          overlayCtx.restore();
        }
      }
      return;
    }

    const draftCluster = draftClusterMaskRef.current;
    if (!draftCluster) return;
    const isAdding = store.toolMode === "brush-add";

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > rSq) continue;
          const px = cx + dx;
          const py = cy + dy;
          if (px < 0 || px >= w || py < 0 || py >= h) continue;
          draftCluster.mask[py * w + px] = isAdding ? 1.0 : 0.0;
        }
      }
      if (overlayCtx) {
        overlayCtx.save();
        if (!isAdding) {
          overlayCtx.globalCompositeOperation = "destination-out";
          overlayCtx.fillStyle = "rgba(0,0,0,1)";
        } else {
          overlayCtx.fillStyle = "rgba(122,12,19,0.45)";
        }
        overlayCtx.beginPath();
        overlayCtx.arc(cx, cy, r, 0, Math.PI * 2);
        overlayCtx.fill();
        overlayCtx.restore();
      }
    }
  }, [store.brushSize, store.imageHeight, store.imageWidth, store.toolMode]);

  const handleCanvasMouseDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const coords = getCanvasCoords(e);
    if (!coords || !store.assignments) return;

    if (store.toolMode === "pan") {
      isPanning.current = true;
      setIsPanningActive(true);
      panStart.current = { x: e.clientX - store.panOffset.x, y: e.clientY - store.panOffset.y };
      return;
    }

    if (store.toolMode === "eyedropper" || store.toolMode === "select") {
      const pixelIndex = coords.y * store.imageWidth + coords.x;
      if (pixelIndex >= 0 && pixelIndex < store.assignments.length) {
        if (store.rugMask && store.rugMask[pixelIndex] === 0) return;
        const clusterId = store.assignments[pixelIndex];
        if (clusterId >= 0) store.selectCluster(clusterId);
      }
      return;
    }

    const totalPixels = store.imageWidth * store.imageHeight;
    if (store.toolMode === "rug-add" || store.toolMode === "rug-remove") {
      draftRugMaskRef.current = store.rugMask
        ? new Uint8Array(store.rugMask)
        : new Uint8Array(totalPixels).fill(1);
      draftRugAlphaRef.current = store.rugAlphaMask
        ? new Float32Array(store.rugAlphaMask)
        : new Float32Array(totalPixels).fill(1);
      isPainting.current = true;
      lastPaintPos.current = coords;
      paintSegment(coords.x, coords.y, coords.x, coords.y);
      return;
    }

    if (store.toolMode === "brush-add" || store.toolMode === "brush-remove") {
      if (store.selectedClusterId === null) return;
      const clusterId = store.selectedClusterId;
      const existing = store.maskOverrides.get(clusterId);
      let mask: Float32Array;
      if (existing) {
        mask = new Float32Array(existing);
      } else {
        mask = new Float32Array(totalPixels);
        for (let i = 0; i < totalPixels; i++) {
          mask[i] = store.assignments[i] === clusterId ? 1.0 : 0.0;
        }
      }
      draftClusterMaskRef.current = { clusterId, mask };
      isPainting.current = true;
      lastPaintPos.current = coords;
      paintSegment(coords.x, coords.y, coords.x, coords.y);
    }
  }, [getCanvasCoords, paintSegment, store]);

  const handleCanvasMouseMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (store.toolMode === "pan" && isPanning.current) {
      store.setPanOffset({
        x: e.clientX - panStart.current.x,
        y: e.clientY - panStart.current.y,
      });
      return;
    }

    if (!isPainting.current) return;
    const coords = getCanvasCoords(e);
    if (!coords) return;
    const prev = lastPaintPos.current || coords;
    paintSegment(prev.x, prev.y, coords.x, coords.y);
    lastPaintPos.current = coords;
  }, [getCanvasCoords, paintSegment, store]);

  const handleCanvasMouseUp = useCallback(() => {
    if (isPainting.current) {
      isPainting.current = false;
      lastPaintPos.current = null;

      if (draftRugMaskRef.current && draftRugAlphaRef.current) {
        store.setRugMask(draftRugMaskRef.current, draftRugAlphaRef.current);
        draftRugMaskRef.current = null;
        draftRugAlphaRef.current = null;
      }

      if (draftClusterMaskRef.current) {
        store.pushHistory("Mask edit");
        store.setMaskOverride(draftClusterMaskRef.current.clusterId, draftClusterMaskRef.current.mask);
        draftClusterMaskRef.current = null;
      }
    }
    isPanning.current = false;
    setIsPanningActive(false);
  }, [store]);

  // ============================================================
  // COLOUR CHANGE HANDLER
  // ============================================================
  const applyYarnShadeChange = useCallback((shade: WoolYarnShade) => {
    if (store.selectedClusterId === null) return;
    store.pushHistory(`Map cluster ${store.selectedClusterId} to ${shade.name} (${shade.code})`);
    const mapping = createYarnColorMapping(store.selectedClusterId, shade);
    store.addColorMapping(mapping);
  }, [store]);

  const applyColorChange = useCallback((hex: string) => {
    if (store.selectedClusterId === null) return;
    store.pushHistory(`Change cluster ${store.selectedClusterId} to ${hex}`);
    const mapping = createColorMapping(store.selectedClusterId, hex);
    store.addColorMapping(mapping);
  }, [store]);

  // ============================================================
  // ZOOM
  // ============================================================
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    store.setZoom(store.zoom + delta);
  }, [store]);

  // ============================================================
  // EXPORT
  // ============================================================
  const handleExport = useCallback(async (format: "png" | "jpeg") => {
    if (!store.originalImageData || !store.assignments) return;
    store.setProcessing(true, "Rendering full resolution…");

    try {
      const { fullModifiedData } = renderFullResolution(
        store.originalImage,
        store.originalImageData,
        store.clusters,
        store.assignments,
        store.colorMappings,
        store.maskOverrides.size > 0 ? store.maskOverrides : null,
        store.remapOptions,
        store.fringeConfig,
        store.rugMask,
        store.fringeMask,
        store.detachBackground,
        store.rugAlphaMask
      );

      const blob = await exportImage(fullModifiedData, format);
      const ext = format === "png" ? "png" : "jpg";
      const baseName = store.fileName.replace(/\.[^.]+$/, "");
      downloadBlob(blob, `${baseName}_customised.${ext}`);
    } finally {
      store.setProcessing(false);
    }
  }, [store]);

  const handlePDFExport = useCallback(() => {
    if (!store.originalImageData || !store.assignments) return;

    const { fullOriginalData, fullModifiedData } = renderFullResolution(
      store.originalImage,
      store.originalImageData,
      store.clusters,
      store.assignments,
      store.colorMappings,
      store.maskOverrides.size > 0 ? store.maskOverrides : null,
      store.remapOptions,
      store.fringeConfig,
      store.rugMask,
      store.fringeMask
    );

    const activeVar = store.variations.find((v) => v.id === store.activeVariationId);

    generateColorSpecPDF(
      store.clusters,
      store.colorMappings,
      store.fileName,
      fullOriginalData,
      fullModifiedData,
      store.fringeConfig,
      {
        variationName: activeVar?.name,
        dimensions: store.dimensions,
        materialPreference: store.materialPreference,
      }
    );
  }, [store]);

  // ============================================================
  // KEYBOARD SHORTCUTS
  // ============================================================
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if ((e.metaKey || e.ctrlKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        store.redo();
      } else if (e.key === "v" || e.key === "V") {
        store.setToolMode("select");
      } else if (e.key === "b" || e.key === "B") {
        store.setToolMode("brush-add");
      } else if (e.key === "e" || e.key === "E") {
        store.setToolMode("brush-remove");
      } else if (e.key === "i" || e.key === "I") {
        store.setToolMode("eyedropper");
      } else if (e.key === "h" || e.key === "H") {
        store.setToolMode("pan");
      } else if (e.key === "c" || e.key === "C") {
        store.toggleComparison();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [store]);

  const selectedCluster = store.clusters.find(c => c.id === store.selectedClusterId);
  const selectedMapping = store.colorMappings.find(m => m.clusterId === store.selectedClusterId);
  const hasMapping = !!selectedMapping;
  const activeVariation = store.variations.find(v => v.id === store.activeVariationId) || store.variations[0];
  const closestShadesForSelected = useMemo(
    () => (selectedCluster ? findClosestWoolShades(selectedCluster.originalHex, 4, true) : []),
    [selectedCluster]
  );

  // ============================================================
  // RENDER: Upload screen
  // ============================================================
  if (!store.originalImage) {
    return (
      <div className="min-h-screen bg-[#faf9f7] flex flex-col">
        {/* Header */}
        <div className="border-b border-[#e8e4df] bg-white/80 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 bg-[#7A0C13] rounded-sm flex items-center justify-center shrink-0">
                <Palette size={16} className="text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-serif text-[#1a1a1a] tracking-wide truncate">Safina Rug Studio</h1>
                <p className="text-[10px] tracking-[0.22em] uppercase text-[#999] font-sans truncate">Colour Customisation</p>
              </div>
            </div>
            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              <Link href="/" className="text-[10px] sm:text-[11px] tracking-[0.15em] uppercase text-[#7A0C13] hover:underline font-sans whitespace-nowrap">
                ← Store
              </Link>
              <span className="hidden sm:inline text-[10px] tracking-[0.2em] uppercase text-[#bbb] font-sans">Est. 1970</span>
            </div>
          </div>
        </div>

        {/* Upload area */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div
            className={`w-full max-w-2xl border-2 border-dashed rounded-lg p-8 sm:p-16 text-center transition-all duration-300 cursor-pointer ${
              isDragging
                ? "border-[#7A0C13] bg-[#7A0C13]/5"
                : "border-[#d4cfc8] hover:border-[#7A0C13]/40 hover:bg-[#7A0C13]/[0.02]"
            }`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg"
              className="hidden"
              onChange={handleFileSelect}
            />
            <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-[#f0ece6] flex items-center justify-center">
              <Upload size={24} className="text-[#7A0C13]" />
            </div>
            <h2 className="text-2xl font-serif text-[#1a1a1a] mb-2">Upload Your Rug</h2>
            <p className="text-sm text-[#888] font-sans mb-6">
              Drag and drop a rug photograph, or click to browse
            </p>
            <div className="flex items-center justify-center gap-6 text-[10px] tracking-[0.15em] uppercase text-[#aaa]">
              <span>PNG</span>
              <span className="w-1 h-1 rounded-full bg-[#ccc]" />
              <span>JPG</span>
              <span className="w-1 h-1 rounded-full bg-[#ccc]" />
              <span>JPEG</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-[#e8e4df] py-4 text-center text-[10px] tracking-[0.2em] uppercase text-[#bbb] font-sans">
          Safina Carpets — Luxury Handmade Heritage Rugs
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: Studio workspace
  // ============================================================

  return (
    <div className="h-[100dvh] flex flex-col bg-[#1a1a1a] overflow-hidden select-none">
      {/* Processing overlay */}
      {store.isProcessing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white rounded-lg px-6 py-5 sm:px-8 sm:py-6 flex items-center gap-4 shadow-2xl">
            <Loader2 className="animate-spin text-[#7A0C13] shrink-0" size={24} />
            <span className="text-sm font-sans text-[#333]">{store.processingMessage}</span>
          </div>
        </div>
      )}

      {/* Top toolbar */}
      <div className="min-h-[44px] bg-[#2a2a2a] border-b border-[#333] flex items-center px-2.5 sm:px-3 py-1 gap-1 shrink-0 overflow-x-auto no-scrollbar">
        {/* Logo */}
        <div className="flex items-center gap-2 mr-4 pr-4 border-r border-[#444]">
          <Link href="/" className="text-[10px] text-[#888] hover:text-white mr-1" title="Back to Safina Store">
            ←
          </Link>
          <div className="w-5 h-5 bg-[#7A0C13] rounded-sm flex items-center justify-center">
            <Palette size={11} className="text-white" />
          </div>
          <span className="text-[11px] font-serif text-[#ddd] tracking-wide hidden sm:inline">Safina Rug Studio</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/jpg"
            className="hidden"
            onChange={handleFileSelect}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="ml-2 px-2 py-1 bg-[#333] hover:bg-[#444] text-[#ccc] hover:text-white text-[10px] rounded-sm flex items-center gap-1 transition-colors"
            title="Upload a different rug image"
          >
            <Upload size={11} />
            <span className="hidden md:inline">Change Rug</span>
          </button>
        </div>

        {/* Tools */}
        <ToolBtn icon={<Move size={15} />} label="Select (V)" active={store.toolMode === "select"} onClick={() => store.setToolMode("select")} />
        <ToolBtn icon={<Paintbrush size={15} />} label="Add to mask (B)" active={store.toolMode === "brush-add"} onClick={() => store.setToolMode("brush-add")} />
        <ToolBtn icon={<Eraser size={15} />} label="Remove from mask (E)" active={store.toolMode === "brush-remove"} onClick={() => store.setToolMode("brush-remove")} />
        <ToolBtn icon={<Pipette size={15} />} label="Eyedropper (I)" active={store.toolMode === "eyedropper"} onClick={() => store.setToolMode("eyedropper")} />
        <ToolBtn icon={<Move size={15} />} label="Pan (H)" active={store.toolMode === "pan"} onClick={() => store.setToolMode("pan")} />

        <div className="w-px h-5 bg-[#444] mx-1.5" />

        {/* Rug Foreground Mask & Detach Background Tools */}
        <label
          className={`flex items-center gap-1.5 px-2 py-1 rounded-sm text-[10px] cursor-pointer transition-colors ${
            store.detachBackground
              ? "bg-[#7A0C13] text-white"
              : "bg-[#333] text-[#ccc] hover:bg-[#3f3f3f]"
          }`}
          title="Detach surrounding background from the rug"
        >
          <input
            type="checkbox"
            checked={store.detachBackground}
            onChange={(e) => {
              const checked = e.target.checked;
              if (checked && !store.rugMask && store.originalImageData) {
                const { rugMask, rugAlphaMask } = segmentRugAdvanced(
                  store.originalImageData.data,
                  store.imageWidth,
                  store.imageHeight
                );
                store.setRugMask(rugMask, rugAlphaMask);
              }
              store.setDetachBackground(checked);
            }}
            className="accent-white cursor-pointer"
          />
          <span>Detach Background</span>
        </label>
        <ToolBtn
          icon={<Scan size={15} />}
          label="Show Rug Mask Overlay"
          active={store.showMaskOverlay}
          onClick={() => store.toggleMaskOverlay()}
        />
        <button
          onClick={() => store.setToolMode("rug-add")}
          title="Add missing rug areas to selection"
          className={`px-2 py-1 text-[10px] rounded-sm transition-colors ${
            store.toolMode === "rug-add" ? "bg-[#7A0C13] text-white" : "text-[#aaa] hover:text-white hover:bg-[#444]"
          }`}
        >
          Rug +
        </button>
        <button
          onClick={() => store.setToolMode("rug-remove")}
          title="Remove background areas from rug selection"
          className={`px-2 py-1 text-[10px] rounded-sm transition-colors ${
            store.toolMode === "rug-remove" ? "bg-[#7A0C13] text-white" : "text-[#aaa] hover:text-white hover:bg-[#444]"
          }`}
        >
          Rug −
        </button>

        <div className="w-px h-5 bg-[#444] mx-1.5" />

        {/* Brush size */}
        {(store.toolMode === "brush-add" ||
          store.toolMode === "brush-remove" ||
          store.toolMode === "rug-add" ||
          store.toolMode === "rug-remove") && (
          <div className="flex items-center gap-2 mr-3">
            <span className="text-[10px] text-[#888]">Size</span>
            <input
              type="range"
              min={2}
              max={60}
              value={store.brushSize}
              onChange={(e) => store.setBrushSize(Number(e.target.value))}
              className="w-20 h-1 accent-[#7A0C13]"
            />
            <span className="text-[10px] text-[#aaa] w-5 text-right">{store.brushSize}</span>
          </div>
        )}

        {/* Zoom */}
        <ToolBtn icon={<ZoomOut size={15} />} label="Zoom out" onClick={() => store.setZoom(store.zoom - 0.2)} />
        <span className="text-[10px] text-[#aaa] w-10 text-center">{Math.round(store.zoom * 100)}%</span>
        <ToolBtn icon={<ZoomIn size={15} />} label="Zoom in" onClick={() => store.setZoom(store.zoom + 0.2)} />

        <div className="w-px h-5 bg-[#444] mx-2" />

        {/* Undo/Redo */}
        <ToolBtn icon={<Undo2 size={15} />} label="Undo (⌘Z)" onClick={() => store.undo()} disabled={store.undoStack.length === 0} />
        <ToolBtn icon={<Redo2 size={15} />} label="Redo (⌘⇧Z)" onClick={() => store.redo()} disabled={store.redoStack.length === 0} />

        <div className="flex-1" />

        {/* Right actions */}
        <ToolBtn icon={<SplitSquareHorizontal size={15} />} label="Compare (C)" active={store.showComparison} onClick={() => store.toggleComparison()} />

        <div className="w-px h-5 bg-[#444] mx-2" />

        {/* Export */}
        <button
          onClick={() => handleExport("png")}
          className="px-3 py-1 bg-[#7A0C13] text-white text-[10px] tracking-[0.1em] uppercase rounded-sm hover:bg-[#8f0e16] transition-colors"
        >
          Export PNG
        </button>
        <button
          onClick={() => handleExport("jpeg")}
          className="px-3 py-1 bg-[#444] text-white text-[10px] tracking-[0.1em] uppercase rounded-sm hover:bg-[#555] transition-colors ml-1"
        >
          JPG
        </button>
        <ToolBtn icon={<FileText size={15} />} label="PDF Report" onClick={handlePDFExport} />
        <button
          onClick={() => setShowQuoteModal(true)}
          className="px-3 py-1 bg-[#1e4d3b] text-white text-[10px] tracking-[0.1em] uppercase rounded-sm hover:bg-[#25614a] transition-colors ml-1 flex items-center gap-1.5"
        >
          <Send size={11} />
          <span className="hidden md:inline">Request Quote</span>
        </button>
      </div>

      {/* Variations Bar */}
      <div className="h-9 bg-[#222] border-b border-[#333] flex items-center px-3 gap-2 shrink-0 overflow-x-auto">
        <span className="text-[9px] uppercase tracking-[0.15em] text-[#777] shrink-0">Variations:</span>
        <div className="flex items-center gap-1">
          {store.variations.map((v) => {
            const isActive = v.id === store.activeVariationId;
            const isRenaming = renamingVariationId === v.id;

            return (
              <div
                key={v.id}
                className={`group flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] transition-colors shrink-0 ${
                  isActive
                    ? "bg-[#7A0C13] text-white"
                    : "bg-[#2c2c2c] text-[#bbb] hover:bg-[#363636] hover:text-white"
                }`}
              >
                {isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      store.renameVariation(v.id, renameDraft);
                      setRenamingVariationId(null);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        store.renameVariation(v.id, renameDraft);
                        setRenamingVariationId(null);
                      }}
                      className="w-24 bg-black/30 text-white text-[11px] px-1 rounded-sm focus:outline-none"
                    />
                    <button type="submit" className="text-white">
                      <Check size={11} />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      onClick={() => store.switchVariation(v.id)}
                      onDoubleClick={() => {
                        setRenamingVariationId(v.id);
                        setRenameDraft(v.name);
                      }}
                      className="truncate max-w-[140px]"
                      title="Click to switch · Double-click to rename"
                    >
                      {v.name}
                    </button>
                    {isActive && (
                      <button
                        onClick={() => {
                          setRenamingVariationId(v.id);
                          setRenameDraft(v.name);
                        }}
                        className="opacity-70 hover:opacity-100 ml-0.5"
                        title="Rename variation"
                      >
                        <Pencil size={10} />
                      </button>
                    )}
                    {store.variations.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          store.deleteVariation(v.id);
                        }}
                        className="opacity-60 hover:opacity-100 ml-0.5"
                        title="Delete variation"
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={() => store.createVariation()}
          className="px-2 py-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] text-[#ccc] text-[10px] rounded-sm flex items-center gap-1 shrink-0"
          title="New variation"
        >
          <Plus size={11} /> New
        </button>
        <button
          onClick={() => store.duplicateVariation()}
          className="px-2 py-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] text-[#ccc] text-[10px] rounded-sm flex items-center gap-1 shrink-0"
          title="Duplicate active variation"
        >
          <Copy size={11} /> Duplicate
        </button>
        <button
          onClick={() => setShowVariationCompare(true)}
          className="px-2 py-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] text-[#ccc] text-[10px] rounded-sm flex items-center gap-1 shrink-0"
          title="Compare variations side-by-side"
        >
          <Columns2 size={11} /> Compare
        </button>

        <div className="flex-1" />

        <button
          onClick={() => {
            setLeftPanelOpen(true);
            setLeftTab("specs");
          }}
          className="flex items-center gap-1.5 text-[10px] text-[#bbb] hover:text-white bg-[#2a2a2a] px-2.5 py-1 rounded-sm border border-[#383838] shrink-0"
          title="Edit Rug Size & Specifications"
        >
          <Ruler size={11} className="text-[#7A0C13]" />
          <span>{formatRugDimensions(store.dimensions)}</span>
        </button>
      </div>

      {/* Main workspace */}
      <div className="flex-1 flex relative overflow-hidden min-h-0">
        {/* Mobile/Tablet Backdrop when side panel is open */}
        {(leftPanelOpen || rightPanelOpen) && (
          <div
            onClick={() => {
              setLeftPanelOpen(false);
              setRightPanelOpen(false);
            }}
            className="lg:hidden fixed inset-0 bg-black/55 z-30"
            aria-hidden="true"
          />
        )}

        {/* LEFT PANEL — Palette & Rug Specifications */}
        <div
          className={`${
            leftPanelOpen ? "flex w-72 sm:w-64" : "hidden lg:flex lg:w-0"
          } fixed lg:static inset-y-0 left-0 z-40 lg:z-auto bg-[#222] border-r border-[#333] transition-all duration-200 overflow-hidden shrink-0 flex-col`}
        >
          <div className="p-2.5 border-b border-[#333] flex items-center justify-between shrink-0 gap-1">
            <div className="flex items-center gap-1 flex-1">
              <button
                onClick={() => setLeftTab("palette")}
                className={`flex-1 py-1 px-2 rounded-sm text-[10px] tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition-colors ${
                  leftTab === "palette" ? "bg-[#7A0C13] text-white" : "text-[#999] hover:text-white hover:bg-[#2c2c2c]"
                }`}
              >
                <Palette size={12} /> Palette
              </button>
              <button
                onClick={() => setLeftTab("specs")}
                className={`flex-1 py-1 px-2 rounded-sm text-[10px] tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition-colors ${
                  leftTab === "specs" ? "bg-[#7A0C13] text-white" : "text-[#999] hover:text-white hover:bg-[#2c2c2c]"
                }`}
              >
                <Ruler size={12} /> Size
              </button>
            </div>
            <button onClick={() => setLeftPanelOpen(false)} className="text-[#666] hover:text-white p-1">
              <ChevronLeft size={14} />
            </button>
          </div>

          {leftTab === "specs" ? (
            <RugSpecificationsPanel
              dimensions={store.dimensions}
              materialPreference={store.materialPreference}
              imageWidth={store.imageWidth}
              imageHeight={store.imageHeight}
              onChangeDimensions={(patch) => store.setDimensions(patch)}
              onChangeMaterial={(mat) => store.setMaterialPreference(mat)}
            />
          ) : (
            <>
              {/* Swatches */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {store.clusters.map((cluster) => {
                  const mapping = store.colorMappings.find(m => m.clusterId === cluster.id);
                  const isSelected = store.selectedClusterId === cluster.id;

                  return (
                    <button
                      key={cluster.id}
                      onClick={() => store.selectCluster(isSelected ? null : cluster.id)}
                      className={`w-full flex items-center gap-2 px-2 py-2 rounded-sm transition-all ${
                        isSelected ? "bg-[#7A0C13]/20 ring-1 ring-[#7A0C13]" : "hover:bg-[#2a2a2a]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div
                          className="w-7 h-7 rounded-sm border border-[#444] shadow-inner"
                          style={{ background: cluster.originalHex }}
                        />
                        {mapping && (
                          <>
                            <span className="text-[10px] text-[#666]">→</span>
                            <div
                              className="w-7 h-7 rounded-sm border border-[#444] shadow-inner"
                              style={{ background: mapping.targetHex }}
                            />
                          </>
                        )}
                      </div>
                      <div className="flex-1 text-left min-w-0">
                        <div className="text-[10px] text-[#ccc] truncate">
                          {mapping?.yarnShade
                            ? `${mapping.yarnShade.code} · ${mapping.yarnShade.name}`
                            : mapping
                            ? mapping.targetHex.toUpperCase()
                            : cluster.hex.toUpperCase()}
                        </div>
                        <div className="text-[9px] text-[#666]">{cluster.percentage.toFixed(1)}%</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Toggle left panel (desktop collapsed) */}
        {!leftPanelOpen && (
          <button
            onClick={() => setLeftPanelOpen(true)}
            className="hidden lg:flex absolute left-0 top-1/2 -translate-y-1/2 z-10 w-5 h-12 bg-[#333] items-center justify-center rounded-r-md hover:bg-[#444]"
            aria-label="Open palette panel"
          >
            <ChevronRight size={12} className="text-[#aaa]" />
          </button>
        )}

        {/* CANVAS AREA */}
        <div
          ref={containerRef}
          className="flex-1 overflow-hidden relative bg-[#1a1a1a]"
          style={{ cursor: store.toolMode === "pan" ? "grab" : store.toolMode === "eyedropper" ? "crosshair" : "default" }}
        >
          {/* Comparison slider */}
          {store.showComparison && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-[#2a2a2a]/90 backdrop-blur rounded-full px-4 py-2">
              <span className="text-[10px] text-[#888]">Before</span>
              <input
                type="range"
                min={0}
                max={100}
                value={store.comparisonPosition}
                onChange={(e) => store.setComparisonPosition(Number(e.target.value))}
                className="w-40 h-1 accent-[#7A0C13]"
              />
              <span className="text-[10px] text-[#888]">After</span>
            </div>
          )}

          <div
            className="w-full h-full flex items-center justify-center"
            onWheel={handleWheel}
          >
            <div
              style={{
                transform: `scale(${store.zoom}) translate(${store.panOffset.x / store.zoom}px, ${store.panOffset.y / store.zoom}px)`,
                transformOrigin: "center center",
                transition: isPanningActive ? "none" : "transform 0.1s ease-out",
              }}
              className="relative"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasMouseDown}
                onPointerMove={handleCanvasMouseMove}
                onPointerUp={handleCanvasMouseUp}
                onPointerCancel={handleCanvasMouseUp}
                onPointerLeave={handleCanvasMouseUp}
                className="max-w-full max-h-[calc(100dvh-10rem)] lg:max-h-[calc(100dvh-6rem)] shadow-2xl touch-none"
                style={{
                  imageRendering: store.zoom > 2 ? "pixelated" : "auto",
                  ...(store.detachBackground
                    ? {
                        backgroundColor: "#242424",
                        backgroundImage:
                          "linear-gradient(45deg, #2d2d2d 25%, transparent 25%), linear-gradient(-45deg, #2d2d2d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2d2d2d 75%), linear-gradient(-45deg, transparent 75%, #2d2d2d 75%)",
                        backgroundSize: "16px 16px",
                        backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                      }
                    : {}),
                }}
              />
              <canvas
                ref={overlayCanvasRef}
                className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-50"
              />
            </div>
          </div>
        </div>

        {/* RIGHT PANEL — Colour Editor (Bottom sheet on mobile, sidebar on desktop) */}
        <div
          className={`${
            rightPanelOpen
              ? "flex inset-x-0 bottom-0 h-[58vh] rounded-t-xl border-t lg:rounded-none lg:border-t-0 lg:h-auto lg:inset-y-0 lg:right-0 lg:left-auto lg:w-80"
              : "hidden lg:flex lg:w-0"
          } fixed lg:static z-40 lg:z-auto bg-[#222] lg:border-l border-[#333] transition-all duration-200 overflow-hidden shrink-0 flex-col`}
        >
          <div className="p-3 border-b border-[#333] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Sun size={14} className="text-[#7A0C13]" />
              <span className="text-[11px] tracking-[0.12em] uppercase text-[#ccc] font-sans">Colour Editor</span>
            </div>
            <button onClick={() => setRightPanelOpen(false)} className="text-[#666] hover:text-white">
              <ChevronRight size={14} />
            </button>
          </div>

          {store.selectedClusterId !== null && selectedCluster ? (
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Selected colour info */}
              <div className="space-y-2">
                <span className="text-[10px] text-[#888] uppercase tracking-wider">Original Colour</span>
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-sm border border-[#444]"
                    style={{ background: selectedCluster.originalHex }}
                  />
                  <div>
                    <div className="text-[11px] text-[#ccc] font-mono">{selectedCluster.originalHex.toUpperCase()}</div>
                    <div className="text-[10px] text-[#666]">
                      RGB({selectedCluster.originalRgb.r}, {selectedCluster.originalRgb.g}, {selectedCluster.originalRgb.b})
                    </div>
                    <div className="text-[10px] text-[#666]">{selectedCluster.percentage.toFixed(1)}% coverage</div>
                  </div>
                </div>
              </div>

              {/* Instant Colour Picker + Wool Yarn Swatches (Direct Outside Access) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#888] uppercase tracking-wider">Pick New Colour</span>
                  <button
                    type="button"
                    onClick={() => setShowYarnLibrary(true)}
                    className="text-[9px] text-[#c8a2a4] hover:text-white underline flex items-center gap-1"
                  >
                    <BookOpen size={11} />
                    Full Library
                  </button>
                </div>

                {/* Active replacement preview + instant native colour wheel */}
                <div className="bg-[#2a2a2a] border border-[#3a3a3a] rounded-sm p-2.5 flex items-center gap-2.5">
                  <label
                    className="relative w-10 h-10 rounded-sm border border-[#555] shrink-0 cursor-pointer overflow-hidden"
                    style={{ background: selectedMapping?.targetHex || colorPickerValue }}
                    title="Click to pick any custom colour live"
                  >
                    <input
                      type="color"
                      value={selectedMapping?.targetHex || colorPickerValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setColorPickerValue(val);
                        setHexInputValue(val.toUpperCase());
                        setRgbInput(hexToRgb(val));
                        applyColorChange(val);
                      }}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>
                  <div className="min-w-0 flex-1">
                    {selectedMapping?.yarnShade ? (
                      <>
                        <div className="text-[11px] font-medium text-white truncate">
                          {selectedMapping.yarnShade.name}
                        </div>
                        <div className="text-[10px] font-mono text-[#c8a2a4]">
                          {selectedMapping.yarnShade.code} · {selectedMapping.targetHex.toUpperCase()}
                        </div>
                      </>
                    ) : selectedMapping ? (
                      <>
                        <div className="text-[11px] font-mono text-[#ddd]">
                          {selectedMapping.targetHex.toUpperCase()}
                        </div>
                        <div className="text-[9px] text-[#888]">Tap swatch or colour box to change</div>
                      </>
                    ) : (
                      <>
                        <div className="text-[11px] text-[#ccc]">Tap a shade below</div>
                        <div className="text-[9px] text-[#777]">Or tap the colour box for custom</div>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Wool Yarn Swatch Grid */}
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Search wool shade or code..."
                    value={inlineYarnSearch}
                    onChange={(e) => setInlineYarnSearch(e.target.value)}
                    className="w-full bg-[#2a2a2a] border border-[#3a3a3a] text-[11px] text-[#ddd] px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-[#7A0C13]"
                  />

                  <div className="flex gap-1 overflow-x-auto pb-1 custom-scrollbar">
                    {["All", ...WOOL_COLOUR_FAMILIES].map((fam) => (
                      <button
                        key={fam}
                        type="button"
                        onClick={() => setInlineFamily(fam)}
                        className={`px-2 py-1 rounded-sm text-[9px] whitespace-nowrap transition-colors shrink-0 ${
                          inlineFamily === fam
                            ? "bg-[#7A0C13] text-white"
                            : "bg-[#2c2c2c] text-[#aaa] hover:text-white"
                        }`}
                      >
                        {fam}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-6 gap-1.5 max-h-44 overflow-y-auto pr-0.5 custom-scrollbar">
                    {filteredInlineShades.map((shade) => {
                      const isActiveShade = selectedMapping?.yarnShade?.id === shade.id;
                      return (
                        <button
                          key={shade.id}
                          type="button"
                          onClick={() => applyYarnShadeChange(shade)}
                          title={`${shade.name} (${shade.code})`}
                          className={`aspect-square rounded-sm border transition-all relative ${
                            isActiveShade
                              ? "border-white ring-2 ring-[#7A0C13] scale-105 z-10"
                              : "border-black/40 hover:border-white/70 hover:scale-105"
                          }`}
                          style={{ background: shade.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Closest Wool Yarn Matches */}
              {closestShadesForSelected.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] text-[#888] uppercase tracking-wider">Closest Wool Matches</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {closestShadesForSelected.map(({ shade }) => {
                      const isActiveShade = selectedMapping?.yarnShade?.id === shade.id;
                      return (
                        <button
                          key={shade.id}
                          onClick={() => applyYarnShadeChange(shade)}
                          className={`flex items-center gap-2 p-1.5 rounded-sm border text-left transition-all ${
                            isActiveShade
                              ? "border-[#7A0C13] bg-[#7A0C13]/20"
                              : "border-[#383838] bg-[#2a2a2a] hover:border-[#555]"
                          }`}
                          title={`${shade.name} (${shade.code}) — ${shade.material}`}
                        >
                          <div
                            className="w-5 h-5 rounded-sm border border-black/30 shrink-0"
                            style={{ background: shade.hex }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[9px] text-[#ddd] truncate">{shade.name.replace(" (Sample)", "")}</div>
                            <div className="text-[8px] font-mono text-[#888]">{shade.code}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Collapsible Non-Standard Custom HEX Fallback (for backward compatibility only) */}
              <div className="pt-1 border-t border-[#333]">
                <button
                  type="button"
                  onClick={() => setShowCustomHexFallback(!showCustomHexFallback)}
                  className="w-full flex items-center justify-between text-[9px] uppercase tracking-wider text-[#666] hover:text-[#999] py-1"
                >
                  <span>Advanced: Custom HEX (Non-Standard)</span>
                  <ChevronDown size={12} className={`transition-transform ${showCustomHexFallback ? "rotate-180" : ""}`} />
                </button>
                {showCustomHexFallback && (
                  <div className="space-y-2 pt-2">
                    <p className="text-[9px] text-amber-400/80 leading-relaxed">
                      Custom HEX colours are not linked to manufacturing wool yarn codes.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={colorPickerValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          setColorPickerValue(val);
                          setHexInputValue(val.toUpperCase());
                          setRgbInput(hexToRgb(val));
                        }}
                        className="w-9 h-9 rounded-sm cursor-pointer border border-[#444] bg-transparent"
                      />
                      <div className="flex-1 space-y-1.5">
                        <input
                          type="text"
                          placeholder="#FF0000"
                          value={hexInputValue}
                          onChange={(e) => setHexInputValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && hexInputValue.match(/^#?[0-9a-fA-F]{6}$/)) {
                              const hex = hexInputValue.startsWith("#") ? hexInputValue : `#${hexInputValue}`;
                              applyColorChange(hex);
                              setColorPickerValue(hex);
                              setRgbInput(hexToRgb(hex));
                            }
                          }}
                          className="w-full bg-[#333] border border-[#444] text-[11px] text-[#ccc] px-2 py-1 rounded-sm font-mono focus:outline-none focus:border-[#7A0C13]"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          {(["r", "g", "b"] as const).map((ch) => (
                            <div key={ch} className="flex items-center bg-[#333] border border-[#444] rounded-sm px-1.5 py-0.5">
                              <span className="text-[9px] text-[#666] uppercase mr-1">{ch}</span>
                              <input
                                type="number"
                                min={0}
                                max={255}
                                value={rgbInput[ch]}
                                onChange={(e) => {
                                  const v = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                                  const next = { ...rgbInput, [ch]: v };
                                  setRgbInput(next);
                                  const hex = rgbToHex(next.r, next.g, next.b);
                                  setColorPickerValue(hex);
                                  setHexInputValue(hex.toUpperCase());
                                }}
                                className="w-full bg-transparent text-[10px] text-[#ccc] font-mono focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => applyColorChange(colorPickerValue)}
                      className="w-full py-1.5 bg-[#333] text-[#ccc] text-[10px] tracking-[0.1em] uppercase rounded-sm hover:bg-[#444] transition-colors"
                    >
                      Apply Custom HEX
                    </button>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="space-y-1 pt-2 border-t border-[#333]">
                {hasMapping && (
                  <button
                    onClick={() => {
                      store.pushHistory(`Reset cluster ${store.selectedClusterId}`);
                      store.removeColorMapping(store.selectedClusterId!);
                    }}
                    className="w-full py-1.5 bg-[#333] text-[10px] tracking-[0.1em] uppercase text-[#ccc] rounded-sm hover:bg-[#444] transition-colors flex items-center justify-center gap-2"
                  >
                    <RotateCcw size={12} /> Reset This Colour
                  </button>
                )}
                <button
                  onClick={() => store.resetAll()}
                  className="w-full py-1.5 bg-[#333] text-[10px] tracking-[0.1em] uppercase text-[#aaa] rounded-sm hover:bg-[#444] transition-colors flex items-center justify-center gap-2"
                >
                  <RotateCcw size={12} /> Reset All Changes
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="text-center">
                <Eye size={32} className="mx-auto mb-3 text-[#444]" />
                <p className="text-[11px] text-[#666]">Select a colour swatch from the palette or click on the rug to begin editing.</p>
                <p className="text-[9px] text-[#555] mt-3">
                  Shortcuts: V select · B brush · E erase · I eyedropper · H pan
                </p>
              </div>
            </div>
          )}

          {/* File & Specs info */}
          <div className="p-3 border-t border-[#333] shrink-0">
            <div className="text-[9px] text-[#777] space-y-0.5">
              <div className="truncate text-[#aaa]">{activeVariation?.name} · {formatRugDimensions(store.dimensions)}</div>
              <div className="truncate">{store.fileName}</div>
              <div>{store.originalImage?.naturalWidth || store.imageWidth} × {store.originalImage?.naturalHeight || store.imageHeight}px · {store.colorMappings.length} colour{store.colorMappings.length !== 1 ? "s" : ""} modified</div>
            </div>
          </div>
        </div>

        {/* Toggle right panel (desktop collapsed) */}
        {!rightPanelOpen && (
          <button
            onClick={() => setRightPanelOpen(true)}
            className="hidden lg:flex absolute right-0 top-1/2 -translate-y-1/2 z-10 w-5 h-12 bg-[#333] items-center justify-center rounded-l-md hover:bg-[#444]"
            aria-label="Open colour editor panel"
          >
            <ChevronLeft size={12} className="text-[#aaa]" />
          </button>
        )}
      </div>

      {/* Mobile / Tablet Live Colour Strip (< 1024px) — change colours without covering the rug */}
      {store.clusters.length > 0 && !leftPanelOpen && !rightPanelOpen && (
        <div className="lg:hidden bg-[#1b1b1b] border-t border-[#333] px-3 py-2 space-y-2 shrink-0">
          {/* Detected rug colours */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="text-[9px] uppercase tracking-wider text-[#888] shrink-0">Rug:</span>
            {store.clusters.map((cluster) => {
              const mapping = store.colorMappings.find((m) => m.clusterId === cluster.id);
              const isSelected = store.selectedClusterId === cluster.id;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={() => store.selectCluster(cluster.id)}
                  className={`w-7 h-7 rounded-sm shrink-0 border transition-transform ${
                    isSelected ? "border-white ring-2 ring-[#7A0C13] scale-110" : "border-white/20"
                  }`}
                  style={{ background: mapping?.targetHex || cluster.originalHex }}
                  title={`Select ${cluster.originalHex}`}
                />
              );
            })}
          </div>

          {/* 1-tap replacement shades when a rug colour is selected */}
          {selectedCluster && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-[#2b2b2b]">
              <label
                className="relative w-7 h-7 rounded-sm border border-dashed border-white/50 shrink-0 flex items-center justify-center cursor-pointer overflow-hidden"
                style={{ background: selectedMapping?.targetHex || colorPickerValue }}
                title="Custom colour"
              >
                <Palette size={12} className="text-white drop-shadow" />
                <input
                  type="color"
                  value={selectedMapping?.targetHex || colorPickerValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    setColorPickerValue(val);
                    setHexInputValue(val.toUpperCase());
                    setRgbInput(hexToRgb(val));
                    applyColorChange(val);
                  }}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                />
              </label>

              {WOOL_YARN_SHADES.filter((s) => s.available).slice(0, 24).map((shade) => {
                const isActive = selectedMapping?.yarnShade?.id === shade.id;
                return (
                  <button
                    key={shade.id}
                    type="button"
                    onClick={() => applyYarnShadeChange(shade)}
                    className={`w-7 h-7 rounded-sm shrink-0 border ${
                      isActive ? "border-white ring-2 ring-[#7A0C13]" : "border-black/40"
                    }`}
                    style={{ background: shade.hex }}
                    title={shade.name}
                  />
                );
              })}

              {hasMapping && (
                <button
                  type="button"
                  onClick={() => {
                    store.pushHistory(`Reset cluster ${store.selectedClusterId}`);
                    store.removeColorMapping(store.selectedClusterId!);
                  }}
                  className="px-2 py-1 text-[9px] uppercase tracking-wider bg-[#2e2e2e] text-[#ddd] rounded-sm shrink-0"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile / Tablet Quick Bar (< 1024px) */}
      <div className="lg:hidden bg-[#222] border-t border-[#333] px-3 py-2 flex items-center justify-between gap-2 shrink-0 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            setLeftTab("palette");
            setLeftPanelOpen(true);
            setRightPanelOpen(false);
          }}
          className="flex-1 py-2 px-2.5 bg-[#2e2e2e] hover:bg-[#383838] text-white text-[10px] uppercase tracking-wider rounded-sm flex items-center justify-center gap-1.5"
        >
          <Palette size={13} className="text-[#e08b90]" />
          <span>Palette ({store.clusters.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setLeftTab("specs");
            setLeftPanelOpen(true);
            setRightPanelOpen(false);
          }}
          className="py-2 px-3 bg-[#2e2e2e] hover:bg-[#383838] text-white text-[10px] uppercase tracking-wider rounded-sm flex items-center justify-center gap-1.5"
        >
          <Ruler size={13} className="text-[#e08b90]" />
          <span>Size</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setRightPanelOpen(true);
            setLeftPanelOpen(false);
          }}
          className={`flex-1 py-2 px-2.5 text-[10px] uppercase tracking-wider rounded-sm flex items-center justify-center gap-1.5 ${
            selectedCluster
              ? "bg-[#7A0C13] text-white"
              : "bg-[#2e2e2e] text-white/80"
          }`}
        >
          {selectedCluster && (
            <span
              className="w-3 h-3 rounded-xs border border-white/40 shrink-0"
              style={{ background: selectedMapping?.targetHex || selectedCluster.hex }}
            />
          )}
          <span>{selectedCluster ? "Edit Colour" : "Colour Editor"}</span>
        </button>
      </div>

      {/* Wool Yarn Colour Library Modal */}
      {selectedCluster && (
        <WoolYarnLibraryModal
          isOpen={showYarnLibrary}
          onClose={() => setShowYarnLibrary(false)}
          originalHex={selectedCluster.originalHex}
          selectedShadeId={selectedMapping?.yarnShade?.id}
          onSelectShade={applyYarnShadeChange}
        />
      )}

      {/* Variation Comparison Modal */}
      <VariationComparisonModal
        isOpen={showVariationCompare}
        onClose={() => setShowVariationCompare(false)}
        variations={store.variations}
        activeVariationId={store.activeVariationId}
        originalImageData={store.originalImageData}
        clusters={store.clusters}
        assignments={store.assignments}
        rugMask={store.rugMask}
        fringeMask={store.fringeMask}
        remapOptions={store.remapOptions}
        onSelectVariation={(id) => store.switchVariation(id)}
      />

      {/* Request a Quote Modal */}
      <RequestQuoteModal
        isOpen={showQuoteModal}
        onClose={() => setShowQuoteModal(false)}
        variationId={store.activeVariationId}
        variationName={activeVariation?.name || "Variation A"}
        dimensions={store.dimensions}
        materialPreference={store.materialPreference}
        fileName={store.fileName}
        clusters={store.clusters}
        colorMappings={store.colorMappings}
        originalImageData={store.originalImageData}
        previewImageData={store.previewImageData}
      />
    </div>
  );
}

// ============================================================
// Sub-components
// ============================================================

function ToolBtn({
  icon,
  label,
  active,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`w-7 h-7 flex items-center justify-center rounded-sm transition-all ${
        active
          ? "bg-[#7A0C13] text-white"
          : disabled
          ? "text-[#555] cursor-not-allowed"
          : "text-[#999] hover:text-white hover:bg-[#444]"
      }`}
    >
      {icon}
    </button>
  );
}

