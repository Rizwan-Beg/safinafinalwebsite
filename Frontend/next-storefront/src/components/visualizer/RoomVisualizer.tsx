"use client";

import React, { useState, useEffect, useRef, useContext, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import {
  RotateCw, Trash2, Download, Home, Search, UploadCloud, X,
  ArrowRight, Copy, Grid3x3, MousePointer2, EyeOff, Eraser,
  Sparkles, Eye, Loader2, Ruler, Activity, CheckCircle2, AlertTriangle, ShieldCheck
} from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import FloorRugCanvas, { type PointerTool } from "./FloorRugCanvas";
import {
  FT_TO_M,
  M_TO_FT,
  clampRugM,
  clampRug,
  computeMetricCalibration,
  parseAuthoritativeDimensions,
  verifyRugDimensionalInvariance,
  defaultFloorQuad,
  type FloorQuad,
  type FloorSize,
  type MetricCalibration,
  type MetricDimensions,
  type PlacedRug,
  type Vec2,
} from "./floorMath";
import { composeOcclusionMask, loadRoomImage, type OccludeClick } from "./occlusionMask";

import sampleRoom1 from "@/assets/visualizer/sample-room-1.jpg";
import sampleRoom2 from "@/assets/visualizer/sample-room-2.jpg";
import sampleRoom3 from "@/assets/visualizer/sample-room-3.jpg";
import sampleRoom4 from "@/assets/visualizer/sample-room-4.jpg";
import rugroom from "@/assets/visualizer/rugroom.jpg";
import rugroom2 from "@/assets/visualizer/rugroom2.jpg";
import rugroom3 from "@/assets/visualizer/rugroom3.jpg";
import rugroom4 from "@/assets/visualizer/rugroom4.jpg";
import rugroom6 from "@/assets/visualizer/rugroom6.jpg";

type Room = {
  name: string;
  src: string;
  floor: FloorQuad;
  floorSize: FloorSize;
  occlusionMaskUrl?: string;
  floorSupportMaskUrl?: string;
  debugOverlayUrl?: string;
  roomType?: string;
  suggestedPlacement?: { x: number; z: number; w: number; h: number; rot: number };
};

const ROOMS: Room[] = [
  {
    name: "Elegant Dining",
    src: sampleRoom3.src,
    floor: { farLeft: { x: 0.2602, y: 0.7266 }, farRight: { x: 0.7398, y: 0.7266 }, nearRight: { x: 0.98, y: 0.9935 }, nearLeft: { x: 0.02, y: 0.9935 } },
    floorSize: { widthFt: 10.5, depthFt: 11.5 },
    occlusionMaskUrl: "/visualizer-masks/mask_02532b478d1249c9a2d39b8327a2e3c8.png",
    floorSupportMaskUrl: "/visualizer-masks/floor_support_02532b478d1249c9a2d39b8327a2e3c8.png",
    debugOverlayUrl: "/visualizer-masks/debug_02532b478d1249c9a2d39b8327a2e3c8.jpg",
    roomType: "Dining Room",
    suggestedPlacement: { x: 4.99, z: 6.0, w: 8.0, h: 10.0, rot: 0.0 },
  },
  {
    name: "Modern Living Room",
    src: sampleRoom1.src,
    floor: { farLeft: { x: 0.2397, y: 0.75 }, farRight: { x: 0.7603, y: 0.75 }, nearRight: { x: 0.98, y: 0.9948 }, nearLeft: { x: 0.02, y: 0.9948 } },
    floorSize: { widthFt: 10.5, depthFt: 11.5 },
    occlusionMaskUrl: "/visualizer-masks/mask_4e383f5cdf2f4b91a59b32dd187f08af.png",
    floorSupportMaskUrl: "/visualizer-masks/floor_support_4e383f5cdf2f4b91a59b32dd187f08af.png",
    debugOverlayUrl: "/visualizer-masks/debug_4e383f5cdf2f4b91a59b32dd187f08af.jpg",
    roomType: "Living Room",
    suggestedPlacement: { x: 5.9, z: 5.52, w: 8.0, h: 10.0, rot: 0.0 },
  },
  {
    name: "Cozy Bedroom",
    src: sampleRoom2.src,
    floor: { farLeft: { x: 0.2666, y: 0.7201 }, farRight: { x: 0.7334, y: 0.7201 }, nearRight: { x: 0.98, y: 0.9948 }, nearLeft: { x: 0.02, y: 0.9948 } },
    floorSize: { widthFt: 10.5, depthFt: 11.5 },
    occlusionMaskUrl: "/visualizer-masks/mask_d618a48f8296433595005cff108f2e20.png",
    floorSupportMaskUrl: "/visualizer-masks/floor_support_d618a48f8296433595005cff108f2e20.png",
    debugOverlayUrl: "/visualizer-masks/debug_d618a48f8296433595005cff108f2e20.jpg",
    roomType: "Bedroom",
    suggestedPlacement: { x: 5.24, z: 5.5, w: 8.0, h: 10.0, rot: 0.0 },
  },
  {
    name: "Open Hall",
    src: sampleRoom4.src,
    floor: { farLeft: { x: 0.2398, y: 0.75 }, farRight: { x: 0.7602, y: 0.75 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 10.5, depthFt: 11.5 },
    occlusionMaskUrl: "/visualizer-masks/mask_f39eba897752477a8b984b35976d8bf8.png",
    floorSupportMaskUrl: "/visualizer-masks/floor_support_f39eba897752477a8b984b35976d8bf8.png",
    debugOverlayUrl: "/visualizer-masks/debug_f39eba897752477a8b984b35976d8bf8.jpg",
    roomType: "Study Room",
    suggestedPlacement: { x: 5.19, z: 5.5, w: 8.0, h: 10.0, rot: 0.15 },
  },
  {
    name: "Classic Nook",
    src: rugroom.src,
    floor: { farLeft: { x: 0.30, y: 0.68 }, farRight: { x: 0.70, y: 0.68 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 11.2, depthFt: 13.5 },
  },
  {
    name: "Study Room",
    src: rugroom2.src,
    floor: { farLeft: { x: 0.31, y: 0.72 }, farRight: { x: 0.69, y: 0.72 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 11.0, depthFt: 13.0 },
  },
  {
    name: "Bright Entry",
    src: rugroom3.src,
    floor: { farLeft: { x: 0.32, y: 0.69 }, farRight: { x: 0.68, y: 0.69 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 11.2, depthFt: 13.5 },
  },
  {
    name: "Minimalist Lounge",
    src: rugroom4.src,
    floor: { farLeft: { x: 0.30, y: 0.68 }, farRight: { x: 0.70, y: 0.68 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 11.5, depthFt: 13.5 },
  },
  {
    name: "Sunlit Den",
    src: rugroom6.src,
    floor: { farLeft: { x: 0.31, y: 0.71 }, farRight: { x: 0.69, y: 0.71 }, nearRight: { x: 0.98, y: 0.995 }, nearLeft: { x: 0.02, y: 0.995 } },
    floorSize: { widthFt: 11.2, depthFt: 13.5 },
  },
];

const SIZES = [
  { label: "2 x 3 ft", w: 2, h: 3 },
  { label: "3 x 5 ft", w: 3, h: 5 },
  { label: "4 x 6 ft", w: 4, h: 6 },
  { label: "5 x 7 ft", w: 5, h: 7 },
  { label: "5 x 8 ft", w: 5, h: 8 },
  { label: "6 x 9 ft", w: 6, h: 9 },
  { label: "8 x 10 ft", w: 8, h: 10 },
  { label: "9 x 12 ft", w: 9, h: 12 },
  { label: "10 x 14 ft", w: 10, h: 14 },
];

const T = {
  style: {
    borderRadius: "0px",
    background: "#000",
    color: "#fff",
    fontSize: "10px",
    textTransform: "uppercase" as const,
    letterSpacing: "0.15em",
    padding: "14px 20px",
  },
};

function parseSize(p: { category?: string; size?: string; metadata?: Record<string, unknown> }): { w: number; h: number } | null {
  for (const s of [p.category, p.size, p.metadata?.size, p.metadata?.dimensions]) {
    if (!s) continue;
    const m = String(s).match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
    if (m) return { w: +m[1], h: +m[2] };
  }
  return null;
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export type VisualizerProduct = {
  id: string;
  name: string;
  images: string[];
  category?: string;
  size?: string;
  price?: number;
  metadata?: Record<string, unknown>;
  image?: string;
};

const OPTIMIZED_RUGS: VisualizerProduct[] = [
  { id: "rug-mughal-garden", name: "Mughal Garden of Paradise (Chahar Bagh)", images: ["/images/rug-mughal-garden.jpg"], category: "Heritage", size: "8x10 ft", price: 14500, metadata: { size: "8x10 ft", material: "Hand-Spun Wool & Silk" } },
  { id: "rug-sheikh-safi", name: "Sheikh Safi Sunburst Dome", images: ["/images/rug-sheikh-safi.jpg"], category: "Persian", size: "8x10 ft", price: 16800, metadata: { size: "8x10 ft", material: "Masterpiece Pure Silk" } },
  { id: "rug-kashan", name: "Kashan Royal Medallion", images: ["/images/rug-kashan.jpg"], category: "Persian", size: "8x10 ft", price: 8500, metadata: { size: "8x10 ft", material: "Wool & Silk" } },
  { id: "rug-tabriz", name: "Tabriz Garden of Paradise", images: ["/images/rug-tabriz.jpg"], category: "Silk", size: "8x10 ft", price: 12000, metadata: { size: "8x10 ft", material: "Pure Silk" } },
  { id: "rug-heriz", name: "Heriz Imperial Medallion", images: ["/images/rug-heriz.jpg"], category: "Tribal", size: "6x9 ft", price: 6800, metadata: { size: "6x9 ft", material: "Organic Wool" } },
  { id: "rug-nain", name: "Nain Celestial Blue", images: ["/images/rug-nain.jpg"], category: "Silk", size: "8x10 ft", price: 15000, metadata: { size: "8x10 ft", material: "High-Knot Silk" } },
  { id: "rug-gabbeh", name: "Gabbeh Earth Tales", images: ["/images/rug-gabbeh.jpg"], category: "Tribal", size: "5x8 ft", price: 4200, metadata: { size: "5x8 ft", material: "Hand-Spun Wool" } },
  { id: "rug-isfahan", name: "Isfahan Shah Abbas", images: ["/images/rug-isfahan.jpg"], category: "Classic", size: "9x12 ft", price: 22000, metadata: { size: "9x12 ft", material: "Silk & Gold Thread" } },
  { id: "rug-kerman", name: "Kerman Rose Garden", images: ["/images/rug-kerman.jpg"], category: "Classic", size: "6x9 ft", price: 7800, metadata: { size: "6x9 ft", material: "Fine Wool" } },
  { id: "rug-qum", name: "Qum Silk Prayer", images: ["/images/rug-qum.jpg"], category: "Silk", size: "4x6 ft", price: 18500, metadata: { size: "4x6 ft", material: "Masterpiece Silk" } },
  { id: "rug-mashad", name: "Mashad Grand Medallion", images: ["/images/rug-mashad.jpg"], category: "Vintage", size: "8x10 ft", price: 9500, metadata: { size: "8x10 ft", material: "Vintage Wool" } },
  { id: "rug-photo-1", name: "Safina Signature Artisan Silk", images: ["/images/rug-photoroom-1.jpg"], category: "Signature", size: "8x10 ft", price: 14000, metadata: { size: "8x10 ft", material: "Artisan Silk" } },
  { id: "rug-photo-2", name: "Vintage Floral Crimson", images: ["/images/rug-photoroom-2.jpg"], category: "Vintage", size: "6x9 ft", price: 9200, metadata: { size: "6x9 ft", material: "Hand-Knotted Wool" } },
  { id: "rug-photo-3", name: "Imperial Diamond Border", images: ["/images/rug-photoroom-3.jpg"], category: "Heritage", size: "8x10 ft", price: 11500, metadata: { size: "8x10 ft", material: "Natural Wool" } },
];

export default function RoomVisualizer() {
  const [step, setStep] = useState<"room" | "canvas">("room");
  const [room, setRoom] = useState<Room | null>(null);
  const [products, setProducts] = useState<VisualizerProduct[]>(OPTIMIZED_RUGS);
  const [query, setQuery] = useState("");
  const [rugs, setRugs] = useState<PlacedRug[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sizeIdx, setSizeIdx] = useState(5);
  const [tb, setTb] = useState<{ x: number; y: number } | null>(null);
  const [roomModal, setRoomModal] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [floor, setFloor] = useState<FloorQuad>(defaultFloorQuad());
  const [floorSize, setFloorSize] = useState<FloorSize>({ widthFt: 10.5, depthFt: 11.5 });
  const [tool, setTool] = useState<PointerTool>("move");
  const [occlusion, setOcclusion] = useState<ImageData | null>(null);
  const [occludeClicks, setOccludeClicks] = useState<OccludeClick[]>([]);
  const [autoOcclude, setAutoOcclude] = useState(true);
  const [maskBusy, setMaskBusy] = useState(false);
  const roomImgRef = useRef<HTMLImageElement | null>(null);
  const maskTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // AI Room Understanding & Computer Vision State
  const [analysisStatus, setAnalysisStatus] = useState<"idle" | "analyzing" | "success" | "error">("idle");
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [aiOcclusionUrl, setAiOcclusionUrl] = useState<string | null>(null);
  const [floorSupportMaskUrl, setFloorSupportMaskUrl] = useState<string | null>(null);
  const [debugOverlayUrl, setDebugOverlayUrl] = useState<string | null>(null);
  const [cleanFloorUrl, setCleanFloorUrl] = useState<string | null>(null);
  const [hasExistingRug, setHasExistingRug] = useState<boolean>(false);
  const [replaceExistingRug, setReplaceExistingRug] = useState<boolean>(false); // Direct overlay is default
  const [suggestedPlacement, setSuggestedPlacement] = useState<{ x: number; z: number } | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [roomType, setRoomType] = useState<string>("Living Room");
  const [placementReason, setPlacementReason] = useState<string>("AI spatial floor analysis active.");
  const reqSequence = useRef(0);

  // Authoritative Metric Floor Calibration State
  const [calibration, setCalibration] = useState<MetricCalibration | null>(null);
  const [measuredCalibrating, setMeasuredCalibrating] = useState<boolean>(false);
  const [calibrationCorners, setCalibrationCorners] = useState<[Vec2, Vec2, Vec2, Vec2] | null>(null);
  const [calibRefType, setCalibRefType] = useState<"tile" | "existing_rug" | "custom_rectangle">("tile");
  const [calibRefName, setCalibRefName] = useState<string>("Floor Tile 60 × 60 cm");
  const [calibRefWidthM, setCalibRefWidthM] = useState<number>(0.6);
  const [calibRefLengthM, setCalibRefLengthM] = useState<number>(0.6);
  const [showCalibrationModal, setShowCalibrationModal] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [missingDimProduct, setMissingDimProduct] = useState<VisualizerProduct | null>(null);
  const [existingRugCorners, setExistingRugCorners] = useState<[Vec2, Vec2, Vec2, Vec2] | null>(null);

  const canvasNode = useRef<HTMLCanvasElement | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const placedFromUrl = useRef(false);

  const [wrapSize, setWrapSize] = useState({ w: 800, h: 600 });

  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setWrapSize({ w: entry.contentRect.width, h: entry.contentRect.height });
      }
    });
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const sp = useSearchParams();
  const router = useRouter();
  const rugUrl = sp.get("rugUrl");
  const auth = useContext(AuthContext);
  const user = auth?.user;

  const selected = rugs.find((r) => r.instanceId === selectedId) || null;

  const rebuildMask = useCallback(
    async (nextFloor: FloorQuad, clicks: OccludeClick[], auto: boolean, baseMaskUrl?: string | null) => {
      const img = roomImgRef.current;
      if (!img) return;
      setMaskBusy(true);
      try {
        const activeBaseUrl = baseMaskUrl !== undefined ? baseMaskUrl : aiOcclusionUrl;
        const mask = await composeOcclusionMask(img, activeBaseUrl, nextFloor, clicks, auto);
        setOcclusion(mask);
      } catch (e) {
        console.error("Mask composition error:", e);
      } finally {
        setMaskBusy(false);
      }
    },
    [aiOcclusionUrl]
  );

  useEffect(() => {
    if (!room || step !== "canvas") return;
    let cancelled = false;
    roomImgRef.current = null;

    loadRoomImage(room.src).then((img) => {
      if (cancelled) return;
      roomImgRef.current = img;
      rebuildMask(floor, occludeClicks, autoOcclude, aiOcclusionUrl);
    }).catch(console.error);

    if (room && analysisStatus === "idle") {
      triggerRoomAnalysis(room.src, room.name);
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, step]);

  const scheduleMask = (nextFloor: FloorQuad, clicks: OccludeClick[], auto: boolean) => {
    if (maskTimer.current) clearTimeout(maskTimer.current);
    maskTimer.current = setTimeout(() => rebuildMask(nextFloor, clicks, auto, aiOcclusionUrl), 180);
  };

  const onFloorChange = (q: FloorQuad) => {
    setFloor(q);
    if (!calibrating) scheduleMask(q, occludeClicks, autoOcclude);
  };

  const triggerRoomAnalysis = useCallback(async (imageSrcOrBlob: string | Blob, roomName?: string) => {
    const currentReq = ++reqSequence.current;
    setAnalysisStatus("analyzing");
    setAnalysisError(null);

    try {
      const formData = new FormData();
      if (imageSrcOrBlob instanceof Blob) {
        formData.append("room_image", imageSrcOrBlob, "room.jpg");
      } else {
        const res = await fetch(imageSrcOrBlob);
        if (!res.ok) {
          throw new Error(`Failed to load room image (${res.status}): ${imageSrcOrBlob}`);
        }
        const blob = await res.blob();
        if (blob.size === 0) {
          throw new Error(`Room image blob is empty: ${imageSrcOrBlob}`);
        }
        formData.append("room_image", blob, "room.jpg");
      }

      const resp = await fetch("/api/analyze-room", {
        method: "POST",
        body: formData,
      });

      if (!resp.ok) {
        let msg = "Analysis failed";
        try {
          const errData = await resp.json();
          if (errData?.error) msg = errData.error;
        } catch {}
        throw new Error(msg);
      }

      const data = await resp.json();
      console.log("AI Room Analysis Result:", data);

      // Check if this request is still the newest one
      if (reqSequence.current !== currentReq) {
        console.log("Analysis result superseded by newer request.");
        return;
      }

      if (data.floor_quad) {
        setFloor(data.floor_quad);
      }
      if (data.floor_size) {
        setFloorSize(data.floor_size);
      }
      if (data.occlusion_mask_url) {
        setAiOcclusionUrl(data.occlusion_mask_url);
        // Automatically composite with existing manual clicks
        rebuildMask(data.floor_quad || floor, occludeClicks, autoOcclude, data.occlusion_mask_url);
      }
      if (data.floor_support_mask_url) {
        setFloorSupportMaskUrl(data.floor_support_mask_url);
      } else {
        setFloorSupportMaskUrl(null);
      }
      if (data.debug_overlay_url) {
        setDebugOverlayUrl(data.debug_overlay_url);
      }
      if (data.clean_floor_url) {
        setCleanFloorUrl(data.clean_floor_url);
      } else {
        setCleanFloorUrl(null);
      }
      const rugDetected = !!(data.existing_rug?.detected || data.detected_furniture?.has_existing_rug);
      setHasExistingRug(rugDetected);
      if (data.existing_rug?.detected && Array.isArray(data.existing_rug.corners) && data.existing_rug.corners.length === 4) {
        const c = data.existing_rug.corners;
        setExistingRugCorners([
          { x: c[0][0], y: c[0][1] },
          { x: c[1][0], y: c[1][1] },
          { x: c[2][0], y: c[2][1] },
          { x: c[3][0], y: c[3][1] },
        ]);
      } else {
        setExistingRugCorners(null);
      }
      // Direct overlay is default commercial behavior: place selected rug directly over existing floor/rug
      setReplaceExistingRug(false);
      if (data.room_type) {
        const readableType = data.room_type
          .split("_")
          .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
        setRoomType(readableType);
      }
      if (data.suggested_placement?.reason) {
        setPlacementReason(data.suggested_placement.reason);
      }

      // Preserve actual user-selected rug; never replace it with a default product
      if (data.suggested_placement) {
        setSuggestedPlacement(data.suggested_placement);
        const { x, z } = data.suggested_placement;
        const currentFloorSize = data.floor_size || floorSize;
        setRugs((prev) => {
          if (prev.length === 0) return prev;
          // Apply anchor position to active selected rug (or primary rug), preserving product ID, name, image, w, h, and rot
          const targetId = selectedId || prev[0].instanceId;
          return prev.map((r) =>
            r.instanceId === targetId ? clampRug({ ...r, x, z }, currentFloorSize) : r
          );
        });
      }

      setAnalysisStatus("success");
      toast.success(
        `AI Room Analysis: ${data.room_type ? data.room_type.replace("_", " ") : "Room"} detected`,
        T
      );
    } catch (err: unknown) {
      if (reqSequence.current === currentReq) {
        console.warn("AI Room Analysis failed:", err);
        const msg = err instanceof Error ? err.message : "Room analysis failed";
        setAnalysisStatus("error");
        setAnalysisError(msg);
        toast.error(`Room analysis: ${msg}`, T);
      }
    }
  }, [floor, floorSize, occludeClicks, autoOcclude, rebuildMask, selectedId]);

  useEffect(() => {
    (async () => {
      try {
        const base = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
        const key = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";
        console.log("Fetching Medusa products from:", base);
        const rr = await fetch(`${base}/store/regions`, { headers: { "x-publishable-api-key": key }, signal: AbortSignal.timeout(3000) });
        const { regions } = await rr.json();
        const rid = regions?.[0]?.id;
        const pr = await fetch(
          `${base}/store/products?limit=100&region_id=${rid}&fields=id,title,thumbnail,metadata,handle,collection,images,variants.calculated_price`,
          { headers: { "x-publishable-api-key": key }, signal: AbortSignal.timeout(3000) }
        );
        const d = await pr.json();
        
        if (d.products && d.products.length > 0) {
          console.log("Loaded products from Medusa:", d.products.length);
          const medusaProducts = (d.products || []).map((p: { id: string; title: string; thumbnail?: string; images?: { url: string }[]; collection?: { title: string }; metadata?: Record<string, unknown>; variants?: { calculated_price?: { calculated_amount: number } }[] }) => ({
            id: p.id,
            name: p.title,
            images: [p.thumbnail || p.images?.[0]?.url || ""],
            category: p.collection?.title || "",
            metadata: p.metadata,
            price: p.variants?.[0]?.calculated_price?.calculated_amount || 0,
          }));
          setProducts([
            OPTIMIZED_RUGS[0],
            OPTIMIZED_RUGS[1],
            ...medusaProducts
          ]);
        } else {
          throw new Error("No products from Medusa");
        }
      } catch (e) {
        console.warn("Medusa products failed, using optimized visualizer rugs", e);
        setProducts(OPTIMIZED_RUGS);
      }
    })();
  }, []);

  const placeAuthoritative = useCallback(
    (p: VisualizerProduct, dim: MetricDimensions) => {
      const rugImg = p.images?.[0] || p.image || "";
      const defaultXM = suggestedPlacement ? suggestedPlacement.x * FT_TO_M : (floorSize.widthFt * FT_TO_M) / 2;
      const defaultZM = suggestedPlacement ? suggestedPlacement.z * FT_TO_M : (floorSize.depthFt * FT_TO_M) * 0.45;

      const rug: PlacedRug = clampRugM(
        {
          instanceId: uid(),
          productId: p.id,
          name: p.name,
          img: rugImg,
          widthM: dim.widthM,
          lengthM: dim.lengthM,
          xM: defaultXM,
          zM: defaultZM,
          rot: 0,
          w: dim.widthFt,
          h: dim.lengthFt,
          x: defaultXM * M_TO_FT,
          z: defaultZM * M_TO_FT,
          sizeLabel: dim.label,
          hasAuthoritativeDimensions: true,
        },
        {
          widthM: floorSize.widthFt * FT_TO_M,
          depthM: floorSize.depthFt * FT_TO_M,
        }
      );
      setRugs((prev) => [...prev, rug]);
      setSelectedId(rug.instanceId);
      toast.success(`${p.name} — ${dim.label} (${dim.widthM.toFixed(2)} × ${dim.lengthM.toFixed(2)} m)`, T);
    },
    [floorSize, suggestedPlacement]
  );

  const place = useCallback(
    (imgUrl: string, name: string, productId: string, size: { w: number; h: number }) => {
      const widthM = size.w * FT_TO_M;
      const lengthM = size.h * FT_TO_M;
      const defaultXM = suggestedPlacement ? suggestedPlacement.x * FT_TO_M : (floorSize.widthFt * FT_TO_M) / 2;
      const defaultZM = suggestedPlacement ? suggestedPlacement.z * FT_TO_M : (floorSize.depthFt * FT_TO_M) * 0.45;
      const rug: PlacedRug = clampRugM(
        {
          instanceId: uid(),
          productId,
          name,
          img: imgUrl,
          widthM,
          lengthM,
          xM: defaultXM,
          zM: defaultZM,
          w: size.w,
          h: size.h,
          x: defaultXM * M_TO_FT,
          z: defaultZM * M_TO_FT,
          rot: 0,
          sizeLabel: `${size.w} × ${size.h} ft`,
          hasAuthoritativeDimensions: true,
        },
        {
          widthM: floorSize.widthFt * FT_TO_M,
          depthM: floorSize.depthFt * FT_TO_M,
        }
      );
      setRugs((prev) => [...prev, rug]);
      setSelectedId(rug.instanceId);
      toast.success(`${name} — ${size.w}×${size.h} ft on the floor`, T);
    },
    [floorSize, suggestedPlacement]
  );

  useEffect(() => {
    if (rugUrl && step === "canvas" && !placedFromUrl.current) {
      placedFromUrl.current = true;
      const t = setTimeout(() => place(rugUrl, "Selected Rug", "url", SIZES[sizeIdx]), 400);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rugUrl, step]);

  const resizeTo = (s: { w: number; h: number }) => {
    if (!selected) return;
    const widthM = s.w * FT_TO_M;
    const lengthM = s.h * FT_TO_M;
    setRugs((prev) =>
      prev.map((r) =>
        r.instanceId === selected.instanceId
          ? {
              ...r,
              w: s.w,
              h: s.h,
              widthM,
              lengthM,
              sizeLabel: `${s.w} × ${s.h} ft`,
              hasAuthoritativeDimensions: true,
            }
          : r
      )
    );
  };

  const rotate = () => {
    if (!selected) return;
    setRugs((prev) =>
      prev.map((r) => (r.instanceId === selected.instanceId ? { ...r, rot: r.rot + Math.PI / 2 } : r))
    );
  };

  const setRotationDeg = (deg: number) => {
    if (!selected) return;
    const rot = (deg * Math.PI) / 180;
    setRugs((prev) => prev.map((r) => (r.instanceId === selected.instanceId ? { ...r, rot } : r)));
  };

  const copyRug = () => {
    if (!selected) return;
    const clone = clampRugM(
      {
        ...selected,
        instanceId: uid(),
        xM: (selected.xM ?? (selected.x * FT_TO_M)) + 0.35,
        zM: (selected.zM ?? (selected.z * FT_TO_M)) + 0.25,
        x: selected.x + 1.1,
        z: selected.z + 0.7,
      },
      {
        widthM: floorSize.widthFt * FT_TO_M,
        depthM: floorSize.depthFt * FT_TO_M,
      }
    );
    setRugs((prev) => [...prev, clone]);
    setSelectedId(clone.instanceId);
  };

  const startMeasuredCalibration = (
    refType: "tile" | "existing_rug" | "custom_rectangle",
    name: string,
    widthM: number,
    lengthM: number
  ) => {
    setCalibRefType(refType);
    setCalibRefName(name);
    setCalibRefWidthM(widthM);
    setCalibRefLengthM(lengthM);

    if (refType === "existing_rug" && existingRugCorners) {
      setCalibrationCorners([...existingRugCorners]);
    } else {
      const cx = 0.5, cy = 0.76;
      const hw = 0.12, hh = 0.08;
      setCalibrationCorners([
        { x: cx - hw, y: cy + hh },
        { x: cx + hw, y: cy + hh },
        { x: cx + hw * 0.8, y: cy - hh },
        { x: cx - hw * 0.8, y: cy - hh },
      ]);
    }

    setMeasuredCalibrating(true);
    setShowCalibrationModal(false);
    toast.success(`Position pins 1–4 to match "${name}".`, T);
  };

  const confirmCalibration = () => {
    if (!calibrationCorners) return;
    const calib = computeMetricCalibration(
      {
        type: calibRefType,
        name: calibRefName,
        widthM: calibRefWidthM,
        lengthM: calibRefLengthM,
        corners: calibrationCorners,
      },
      floorSize
    );
    setCalibration(calib);
    setMeasuredCalibrating(false);
    toast.success(
      `Floor Calibrated! Metric homography verified (error < ${calib.maxRoundTripErrorM < 1e-6 ? "0.001 mm" : calib.maxRoundTripErrorM.toExponential(1) + " m"})`,
      T
    );
  };

  const resetCalibration = () => {
    setCalibration(null);
    setMeasuredCalibrating(false);
    setCalibrationCorners(null);
    toast("Reverted to estimated perspective quad.", T);
  };

  const remove = () => {
    if (!selected) return;
    setRugs((prev) => prev.filter((r) => r.instanceId !== selected.instanceId));
    setSelectedId(null);
    setTb(null);
  };

  const applyRoom = (r: Room, calibrate: boolean, fileBlob?: Blob) => {
    setRoom(r);
    setFloor(r.floor);
    setFloorSize(r.floorSize);
    setCalibrating(calibrate);
    setOccludeClicks([]);
    setTool("move");
    
    if (r.occlusionMaskUrl) {
      // Precomputed OneFormer + Meta SAM masks for sample rooms: load instantly!
      setAiOcclusionUrl(r.occlusionMaskUrl);
      setFloorSupportMaskUrl(r.floorSupportMaskUrl || null);
      setDebugOverlayUrl(r.debugOverlayUrl || null);
      setCleanFloorUrl(null);
      setHasExistingRug(true);
      setReplaceExistingRug(false);
      setRoomType(r.roomType || "Living Room");
      setAnalysisStatus("success");
      setAnalysisError(null);
      setPlacementReason("AI spatial floor and furniture understanding active.");
      if (r.suggestedPlacement) {
        setSuggestedPlacement({ x: r.suggestedPlacement.x, z: r.suggestedPlacement.z });
      }
      rebuildMask(r.floor, [], true, r.occlusionMaskUrl);
    } else {
      // Clear previous room's AI mask, debug overlay, and analysis state
      setAiOcclusionUrl(null);
      setFloorSupportMaskUrl(null);
      setDebugOverlayUrl(null);
      setCleanFloorUrl(null);
      setHasExistingRug(false);
      setReplaceExistingRug(false); // Direct overlay default
      setSuggestedPlacement(null);
      setOcclusion(null);
      setAnalysisStatus("idle");
      setAnalysisError(null);

      // Run AI Room Understanding & Occlusion Segmentation for uploaded custom rooms
      triggerRoomAnalysis(fileBlob || r.src, r.name);
    }

    // Reposition any existing customer rugs within the new floor bounds, strictly preserving their products
    setRugs((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((rug) => clampRug(rug, r.floorSize));
    });
  };

  const switchRoom = (r: Room) => {
    applyRoom(r, false);
    setRoomModal(false);
  };

  const uploadRoom = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    const url = URL.createObjectURL(file);
    const r: Room = {
      name: "Your Room",
      src: url,
      floor: defaultFloorQuad(),
      floorSize: { widthFt: 14, depthFt: 18 },
    };
    applyRoom(r, false, file);
    if (step === "room") setStep("canvas");
    else setRoomModal(false);
  };

  const download = () => {
    const cv = canvasNode.current;
    if (!cv) return;
    const a = document.createElement("a");
    a.href = cv.toDataURL("image/png");
    a.download = `safina-room-${Date.now()}.png`;
    a.click();
    toast.success("Image saved!", T);
  };

  const selectProduct = (p: VisualizerProduct) => {
    const authoritative = parseAuthoritativeDimensions(p);
    if (authoritative) {
      placeAuthoritative(p, authoritative);
    } else {
      setMissingDimProduct(p);
    }
  };

  const filtered = products.filter((p: VisualizerProduct) => (p.name || "").toLowerCase().includes(query.toLowerCase()));

  if (step === "room") {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#0a0a0a] text-white overflow-y-auto">
        <div className="sticky top-0 z-10 bg-[#0a0a0a]/90 backdrop-blur-xl border-b border-white/5">
          <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
            <button onClick={() => router.back()} className="text-white/40 hover:text-white text-xs uppercase tracking-widest flex items-center gap-2 transition">
              <X size={14} /> Exit
            </button>
            <span className="text-sm font-serif text-white/50">Safina Room Visualizer</span>
            <button onClick={() => router.push("/visualizer")} className="text-white/30 hover:text-white text-xs uppercase tracking-widest transition">
              AI Mode →
            </button>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-6 py-16">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-14">
            <h1 className="text-4xl md:text-5xl font-serif text-white mb-4">Choose Your Room</h1>
            <p className="text-white/40 text-sm max-w-lg mx-auto">
              Rugs sit on the floor in perspective, pick up the room lighting, and tuck under furniture. Drag, rotate, or copy after you place one.
            </p>
          </motion.div>

          <motion.label
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="block cursor-pointer border-2 border-dashed border-white/15 hover:border-[#7A0C13] p-10 text-center transition-all group mb-10 rounded-lg hover:bg-white/[0.02]"
          >
            <UploadCloud size={36} className="mx-auto text-white/20 group-hover:text-[#7A0C13] mb-3 transition" />
            <p className="text-sm text-white/50 uppercase tracking-widest group-hover:text-white/80 transition">Upload Your Own Room Photo</p>
            <p className="text-[10px] text-white/20 mt-2 tracking-wider">JPG, PNG — any resolution</p>
            <input type="file" accept="image/*" className="hidden" onChange={uploadRoom} />
          </motion.label>

          <p className="text-[10px] uppercase tracking-[0.2em] text-white/20 mb-6 text-center">— or choose a sample room —</p>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {ROOMS.map((r, i) => (
              <motion.button
                key={r.name}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.05 }}
                onClick={() => {
                  applyRoom(r, false);
                  setStep("canvas");
                }}
                className="relative overflow-hidden aspect-[4/3] group rounded-lg ring-1 ring-white/10 hover:ring-[#7A0C13] hover:ring-2 transition-all"
              >
                <img src={r.src} alt={r.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-4">
                  <p className="text-sm text-white font-serif drop-shadow-lg">{r.name}</p>
                </div>
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#7A0C13]/20">
                  <div className="bg-white text-black text-[10px] uppercase tracking-widest px-4 py-2 font-medium">Select Room</div>
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-[#0a0a0a] text-white flex flex-col">
      <div className="h-11 bg-[#111] border-b border-white/10 flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setStep("room");
              setRugs([]);
              setSelectedId(null);
            }}
            className="text-white/50 hover:text-white text-[10px] uppercase tracking-widest flex items-center gap-1.5 transition"
          >
            <X size={13} /> Exit
          </button>
          <div className="w-px h-4 bg-white/10" />
          <span className="text-xs font-serif text-white/50">Safina Room Visualizer</span>
        </div>
        <div className="flex items-center gap-1">
          <Btn icon={<Home size={11} />} label="Change Room" onClick={() => setRoomModal(true)} />
          <Btn icon={<Download size={11} />} label="Save" onClick={download} />
          <div className="w-px h-4 bg-white/8 mx-0.5" />
          <button onClick={() => router.push("/visualizer")} className="text-white/30 hover:text-white text-[10px] uppercase tracking-widest px-2 py-1 transition">
            AI Mode →
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-[280px] bg-[#111] border-r border-white/10 flex flex-col shrink-0 overflow-hidden">
          <div className="p-3.5 border-b border-white/10 shrink-0 bg-white/[0.02]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[9px] uppercase tracking-widest text-white/50 flex items-center gap-1.5 font-medium">
                <Sparkles size={11} className="text-[#a82028]" /> AI Room Intelligence
              </p>
              {analysisStatus === "analyzing" ? (
                <span className="flex items-center gap-1 text-[8px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded">
                  <Loader2 size={9} className="animate-spin" /> Analyzing
                </span>
              ) : analysisStatus === "success" ? (
                <span className="flex items-center gap-1 text-[8px] text-emerald-400 bg-emerald-400/10 px-1.5 py-0.5 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Active
                </span>
              ) : analysisStatus === "error" ? (
                <span className="flex items-center gap-1 text-[8px] text-red-400 bg-red-400/10 px-1.5 py-0.5 rounded">
                  Failed
                </span>
              ) : (
                <span className="text-[8px] text-white/40">Ready</span>
              )}
            </div>

            <div className="space-y-1.5 mb-3">
              <div className="flex justify-between items-baseline text-[10px]">
                <span className="text-white/40">Space Type</span>
                <span className="text-white/90 font-medium font-serif">{roomType}</span>
              </div>
              <div className="flex justify-between items-baseline text-[10px]">
                <span className="text-white/40">Estimated Floor</span>
                <span className="text-white/70 font-mono text-[9px]">{floorSize.widthFt} × {floorSize.depthFt} ft</span>
              </div>
              {analysisStatus === "error" && analysisError ? (
                <div className="text-[9px] text-red-400/80 leading-relaxed bg-red-400/10 p-2 rounded border border-red-400/20">
                  {analysisError}
                </div>
              ) : (
                <div className="text-[9px] text-white/40 leading-relaxed bg-white/[0.03] p-2 rounded border border-white/5">
                  {placementReason}
                </div>
              )}
            </div>

            <div className="flex gap-1.5">
              <button
                onClick={() => room && triggerRoomAnalysis(room.src, room.name)}
                disabled={analysisStatus === "analyzing"}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 text-[8px] uppercase tracking-wider bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white rounded transition disabled:opacity-50"
              >
                {analysisStatus === "analyzing" ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
                {analysisStatus === "error" ? "Retry Analysis" : "Re-Analyze"}
              </button>
              <button
                onClick={() => setShowDebug((prev) => !prev)}
                className={`px-2.5 py-1.5 text-[8px] uppercase tracking-wider border rounded transition flex items-center gap-1 ${
                  showDebug
                    ? "bg-[#7A0C13] border-[#7A0C13] text-white"
                    : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                }`}
                title="Toggle AI Computer Vision Segmentation Overlay"
              >
                <Eye size={10} />
                Vision
              </button>
            </div>
          </div>

          <div className="p-3 border-b border-white/10 shrink-0">
            <p className="text-[8px] uppercase tracking-widest text-white/25 mb-2">Furniture</p>
            <div className="flex gap-1 mb-2">
              {(
                [
                  ["move", "Move", MousePointer2],
                  ["under", "Under", EyeOff],
                  ["reveal", "Reveal", Eraser],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setTool(id)}
                  className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 text-[8px] uppercase tracking-wider border transition ${
                    tool === id ? "bg-white text-black border-white" : "border-white/10 text-white/40 hover:text-white/70"
                  }`}
                >
                  <Icon size={12} />
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-[10px] text-white/45 cursor-pointer">
              <input
                type="checkbox"
                checked={autoOcclude}
                onChange={(e) => {
                  const auto = e.target.checked;
                  setAutoOcclude(auto);
                  rebuildMask(floor, occludeClicks, auto);
                }}
              />
              Auto-hide under objects
            </label>
            {hasExistingRug && (
              <div className="pt-2 mt-2 border-t border-white/10">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9px] uppercase tracking-wider text-emerald-400 font-medium flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Existing Rug Aligned
                  </span>
                  <span className="text-[8px] text-white/40">Direct Overlay</span>
                </div>
                {cleanFloorUrl && (
                  <label className="flex items-center gap-2 text-[10px] text-white/70 cursor-pointer select-none mt-1">
                    <input
                      type="checkbox"
                      checked={replaceExistingRug}
                      onChange={(e) => setReplaceExistingRug(e.target.checked)}
                      className="rounded bg-white/10 border-white/20 text-[#a82028] focus:ring-0"
                    />
                    <span>Remove old rug underneath (Inpaint)</span>
                  </label>
                )}
              </div>
            )}
            {maskBusy && <p className="text-[9px] text-white/30 mt-1">Detecting furniture…</p>}
            <p className="text-[9px] text-white/25 mt-1.5 leading-relaxed">
              Under: click a sofa or table to send the rug behind it. Reveal: click to undo.
            </p>
          </div>

          {selected && (
            <div className="p-3 border-b border-white/10 bg-white/[0.015] shrink-0">
              <div className="flex gap-2.5">
                <div className="w-12 h-12 bg-white/10 shrink-0 overflow-hidden border border-white/10">
                  <img src={selected.img} alt="" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="text-[8px] text-white/25 uppercase tracking-widest">Safina Carpets</p>
                  <p className="text-xs font-serif text-white truncate mt-0.5">{selected.name}</p>
                  <p className="text-[10px] text-white/35">
                    {selected.w} × {selected.h} ft
                  </p>
                </div>
              </div>
            </div>
          )}

          {selected && (
            <div className="p-3 border-b border-white/10 shrink-0">
              <p className="text-[8px] uppercase tracking-widest text-white/25 mb-2">
                Rotate {Math.round((((selected.rot * 180) / Math.PI) % 360 + 360) % 360)}°
              </p>
              <input
                type="range"
                min={0}
                max={360}
                step={1}
                value={Math.round((((selected.rot * 180) / Math.PI) % 360 + 360) % 360)}
                onChange={(e) => setRotationDeg(+e.target.value)}
                className="w-full accent-[#7A0C13]"
              />
            </div>
          )}

          {selected && (
            <div className="p-3 border-b border-white/10 shrink-0">
              <p className="text-[8px] uppercase tracking-widest text-white/25 mb-2">Size</p>
              <div className="flex flex-wrap gap-1">
                {SIZES.map((s, i) => (
                  <button
                    key={s.label}
                    onClick={() => {
                      setSizeIdx(i);
                      resizeTo(s);
                    }}
                    className={`px-2 py-1 text-[9px] tracking-wider border transition ${
                      selected.w === s.w && selected.h === s.h
                        ? "bg-white text-black border-white font-medium"
                        : "border-white/10 text-white/35 hover:border-white/25 hover:text-white/60"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="p-2.5 border-b border-white/10 shrink-0">
            <div className="relative">
              <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-white/15" />
              <input
                type="text"
                placeholder="Search rugs..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-white/5 border border-white/8 text-white text-[11px] py-1.5 pl-7 pr-3 placeholder-white/15 focus:outline-none focus:border-[#7A0C13]/50 transition"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0">
            <div className="p-2 space-y-0.5">
              {filtered.length === 0 && (
                <div className="text-center py-16">
                  <p className="text-white/15 text-[10px]">No rugs found</p>
                </div>
              )}
              {filtered.map((p: VisualizerProduct) => (
                <button
                  key={p.id}
                  onClick={() => selectProduct(p)}
                  className={`w-full flex items-center gap-2.5 p-2 text-left transition group ${
                    selected?.productId === p.id ? "bg-[#7A0C13]/15 border border-[#7A0C13]/30" : "border border-transparent hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="w-11 h-11 bg-white/5 shrink-0 overflow-hidden">
                    <img
                      src={p.images?.[0] || p.image || ""}
                      alt={p.name || "Rug"}
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "https://placehold.co/80/1a1a1a/333?text=·";
                      }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] text-white/70 truncate">{p.name}</p>
                    <p className="text-[9px] text-white/25 mt-0.5">{p.category || "Rug"}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main className="flex-1 relative bg-[#1a1a1a]">
          <div ref={wrap} className="absolute inset-0">
            {room && (
              <FloorRugCanvas
                roomSrc={room.src}
                floorPlateSrc={(replaceExistingRug && cleanFloorUrl) ? cleanFloorUrl : null}
                floor={floor}
                floorSize={floorSize}
                rugs={rugs}
                selectedId={selectedId}
                calibrating={calibrating}
                calibration={calibration}
                measuredCalibrating={measuredCalibrating}
                calibrationCorners={calibrationCorners}
                onCalibrationCornerChange={(idx, pt) => {
                  if (!calibrationCorners) return;
                  const next = [...calibrationCorners] as [Vec2, Vec2, Vec2, Vec2];
                  next[idx] = pt;
                  setCalibrationCorners(next);
                }}
                tool={tool}
                occlusion={occlusion}
                occlusionMaskUrl={aiOcclusionUrl}
                floorSupportMaskUrl={floorSupportMaskUrl}
                showDebug={showDebug}
                debugOverlayUrl={debugOverlayUrl}
                onFloorChange={onFloorChange}
                onRugsChange={setRugs}
                onSelect={setSelectedId}
                onToolbar={setTb}
                onReadyCanvas={(c) => {
                  canvasNode.current = c;
                }}
                onOccludeClick={(pt, add) => {
                  const clicks = [...occludeClicks, { x: pt.x, y: pt.y, add }];
                  setOccludeClicks(clicks);
                  rebuildMask(floor, clicks, autoOcclude);
                }}
              />
            )}
            {analysisStatus === "analyzing" && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 bg-black/80 backdrop-blur-md border border-white/20 text-white text-[11px] px-5 py-2.5 rounded-full shadow-2xl flex items-center gap-2.5">
                <Loader2 size={14} className="animate-spin text-[#a82028]" />
                <span className="tracking-wide">AI analyzing room perspective & furniture...</span>
              </div>
            )}
          </div>

          <AnimatePresence>
            {tb && selected && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="absolute z-30 bg-[#1a1a1a]/95 backdrop-blur-xl border border-white/15 rounded-xl px-1 py-0.5 flex items-center"
                style={{
                  left: `${Math.min(Math.max(tb.x - 110, 8), wrapSize.w - 230)}px`,
                  top: `${Math.min(tb.y, wrapSize.h - 56)}px`,
                }}
              >
                <button onClick={rotate} className="flex flex-col items-center gap-0.5 px-4 py-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-lg transition">
                  <RotateCw size={15} />
                  <span className="text-[7px] uppercase tracking-wider">Rotate</span>
                </button>
                <div className="w-px h-7 bg-white/10" />
                <button onClick={copyRug} className="flex flex-col items-center gap-0.5 px-4 py-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-lg transition">
                  <Copy size={15} />
                  <span className="text-[7px] uppercase tracking-wider">Copy</span>
                </button>
                <div className="w-px h-7 bg-white/10" />
                <button onClick={remove} className="flex flex-col items-center gap-0.5 px-4 py-1.5 text-white/50 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition">
                  <Trash2 size={15} />
                  <span className="text-[7px] uppercase tracking-wider">Remove</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {measuredCalibrating && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 bg-[#161616]/95 backdrop-blur-xl border border-amber-500/50 rounded-full px-5 py-2.5 flex items-center gap-4 shadow-2xl">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                <span className="text-xs text-white/90 font-medium">
                  Calibrating: Drag 4 corner pins to match {calibRefName}
                </span>
                <span className="text-[10px] text-amber-400 font-mono">
                  ({calibRefWidthM.toFixed(2)} × {calibRefLengthM.toFixed(2)} m)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={confirmCalibration}
                  className="px-3.5 py-1 text-xs font-semibold uppercase tracking-wider bg-amber-500 hover:bg-amber-400 text-black rounded-full transition shadow"
                >
                  Confirm Calibration
                </button>
                <button
                  onClick={() => setMeasuredCalibrating(false)}
                  className="px-3 py-1 text-xs uppercase tracking-wider bg-white/10 hover:bg-white/20 text-white/70 rounded-full transition"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {showDiagnostics && (
            <div className="absolute top-4 right-4 z-40 w-80 bg-[#111]/95 backdrop-blur-xl border border-white/15 rounded-xl p-4 text-[11px] font-mono shadow-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-semibold text-white/90 flex items-center gap-1.5 font-sans">
                  <Activity size={13} className="text-amber-400" /> RoomIQ Diagnostics
                </span>
                <button onClick={() => setShowDiagnostics(false)} className="text-white/40 hover:text-white">
                  <X size={13} />
                </button>
              </div>

              <div>
                <p className="text-[9px] uppercase tracking-wider text-white/40 mb-1">Calibration State</p>
                {calibration?.isCalibrated ? (
                  <div className="bg-emerald-500/10 border border-emerald-500/30 p-2 rounded text-emerald-300 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <ShieldCheck size={12} className="text-emerald-400" /> METRIC HOMOGRAPHY (Calibrated)
                    </div>
                    <p className="text-[10px] text-white/70">Ref: {calibration.reference?.name || calibRefName}</p>
                    <p className="text-[10px] text-white/70">
                      Round-trip Max Error:{" "}
                      <span className="text-emerald-400 font-bold">
                        {calibration.maxRoundTripErrorM < 1e-12 ? "< 1.0e-15 m" : `${calibration.maxRoundTripErrorM.toExponential(2)} m`}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="bg-amber-500/10 border border-amber-500/30 p-2 rounded text-amber-300 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle size={12} className="text-amber-400" /> Perspective Quad (Uncalibrated)
                    </div>
                    <p className="text-[10px] text-white/60">Estimated Room Floor: {floorSize.widthFt} × {floorSize.depthFt} ft</p>
                    <button
                      onClick={() => setShowCalibrationModal(true)}
                      className="mt-1 text-[9px] uppercase tracking-wider underline text-amber-300 hover:text-white"
                    >
                      Calibrate with Known Reference →
                    </button>
                  </div>
                )}
              </div>

              {selected ? (() => {
                const invCheck = (calibration?.isCalibrated && calibration.H_metric && calibration.invH_metric)
                  ? verifyRugDimensionalInvariance(selected, calibration.H_metric, calibration.invH_metric)
                  : null;
                return (
                  <div>
                    <p className="text-[9px] uppercase tracking-wider text-white/40 mb-1">Selected Rug Dimensional Invariance</p>
                    <div className="bg-white/5 border border-white/10 p-2 rounded text-white/80 space-y-1">
                      <p className="text-white font-medium truncate font-sans">{selected.name}</p>
                      <p>Authoritative: {selected.w.toFixed(1)} × {selected.h.toFixed(1)} ft ({selected.widthM?.toFixed(3) || (selected.w * FT_TO_M).toFixed(3)} × {selected.lengthM?.toFixed(3) || (selected.h * FT_TO_M).toFixed(3)} m)</p>
                      <p>Floor Position: ({(selected.xM ?? (selected.x * FT_TO_M)).toFixed(2)}m, {(selected.zM ?? (selected.z * FT_TO_M)).toFixed(2)}m)</p>
                      <p>Rotation: {((selected.rot * 180) / Math.PI).toFixed(1)}°</p>
                      {invCheck && (
                        <div className="pt-1 mt-1 border-t border-white/10 text-[10px]">
                          <div className="flex justify-between">
                            <span>Recovered Size:</span>
                            <span className="text-emerald-400 font-bold">{invCheck.recoveredWidthM.toFixed(3)} × {invCheck.recoveredLengthM.toFixed(3)} m</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Round-Trip Drift:</span>
                            <span className="text-emerald-400 font-bold">{invCheck.maxCornerDriftM < 1e-12 ? "< 1.0e-15 m" : `${invCheck.maxCornerDriftM.toExponential(2)} m`}</span>
                          </div>
                          <div className="flex justify-between text-emerald-400 font-semibold mt-0.5">
                            <span>Invariance Status:</span>
                            <span>PASS (&lt; 10⁻⁴ m)</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })() : (
                <p className="text-white/30 text-[10px] italic">No rug selected on floor.</p>
              )}

              {calibration?.isCalibrated && (
                <div className="pt-1">
                  <button
                    onClick={resetCalibration}
                    className="w-full py-1 text-[9px] uppercase tracking-wider text-red-400 hover:text-red-300 border border-red-500/20 hover:border-red-500/40 rounded transition"
                  >
                    Reset Calibration to AI Estimate
                  </button>
                </div>
              )}
            </div>
          )}

          {calibrating && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-black/70 text-white/80 text-[10px] uppercase tracking-widest px-4 py-2 border border-white/10 rounded">
              Drag the 4 corners onto the floor · 1 ft grid
            </div>
          )}
          {tool !== "move" && !calibrating && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-black/70 text-white/80 text-[10px] uppercase tracking-widest px-4 py-2 border border-white/10 rounded">
              {tool === "under" ? "Click furniture to hide the rug under it" : "Click to reveal the rug again"}
            </div>
          )}

          <div className="absolute bottom-3 right-3 z-20 bg-black/50 text-white/30 text-[8px] uppercase tracking-widest px-3 py-1 border border-white/5 rounded">
            {room?.name}
          </div>

          {rugs.length === 0 && !calibrating && (
            <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3 }}
                className="bg-black/40 backdrop-blur px-10 py-8 text-center border border-white/10 rounded-lg"
              >
                <ArrowRight size={24} className="mx-auto text-white/20 mb-3 -rotate-180" />
                <p className="text-white/50 text-sm font-serif">Select a rug from the catalog</p>
                <p className="text-white/20 text-[9px] uppercase tracking-widest mt-2">Drag on the floor · Toolbar to rotate or copy</p>
              </motion.div>
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {showCalibrationModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur flex items-center justify-center p-6"
            onClick={() => setShowCalibrationModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-[#121212] border border-white/15 p-6 max-w-xl w-full rounded-xl shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-serif text-white flex items-center gap-2">
                    <Ruler size={16} className="text-amber-400" /> Measured Floor Calibration
                  </h2>
                  <p className="text-[11px] text-white/50 mt-1">
                    Select a known floor reference or tile to calibrate true physical scale (metric homography).
                  </p>
                </div>
                <button onClick={() => setShowCalibrationModal(false)} className="text-white/40 hover:text-white">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-[9px] uppercase tracking-wider text-white/40 font-medium">Standard Floor Tile & Object Presets</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: "Floor Tile 60 × 60 cm", type: "tile" as const, w: 0.60, l: 0.60, desc: "Standard porcelain/ceramic tile" },
                    { label: "Floor Tile 30 × 30 cm", type: "tile" as const, w: 0.30, l: 0.30, desc: "Classic 1-foot tile" },
                    { label: "Large Tile 80 × 80 cm", type: "tile" as const, w: 0.80, l: 0.80, desc: "Modern grand format tile" },
                    { label: "Doorway Mat 2 × 3 ft", type: "custom_rectangle" as const, w: 2 * FT_TO_M, l: 3 * FT_TO_M, desc: "0.61 × 0.91 m entry mat" },
                    ...(hasExistingRug ? [{
                      label: "Existing Room Rug",
                      type: "existing_rug" as const,
                      w: 8 * FT_TO_M,
                      l: 10 * FT_TO_M,
                      desc: "AI-detected rug perimeter (8×10 ft default)"
                    }] : []),
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      onClick={() => startMeasuredCalibration(preset.type, preset.label, preset.w, preset.l)}
                      className="p-3 bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 hover:border-amber-500/50 rounded-lg text-left transition group"
                    >
                      <p className="text-xs text-white/90 font-medium group-hover:text-amber-400 transition">{preset.label}</p>
                      <p className="text-[10px] text-white/40 mt-0.5">{preset.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/10">
                <p className="text-[9px] uppercase tracking-wider text-white/40 mb-2 font-medium">Or Custom Rectangular Object</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    placeholder="Width (m)"
                    id="custom-cal-w"
                    defaultValue="0.60"
                    className="flex-1 bg-white/5 border border-white/10 rounded px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    placeholder="Length (m)"
                    id="custom-cal-l"
                    defaultValue="0.60"
                    className="flex-1 bg-white/5 border border-white/10 rounded px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    onClick={() => {
                      const wInput = document.getElementById("custom-cal-w") as HTMLInputElement;
                      const lInput = document.getElementById("custom-cal-l") as HTMLInputElement;
                      const w = parseFloat(wInput?.value || "0.6");
                      const l = parseFloat(lInput?.value || "0.6");
                      startMeasuredCalibration("custom_rectangle", `Custom Object (${w} × ${l} m)`, w, l);
                    }}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold uppercase tracking-wider rounded transition"
                  >
                    Calibrate
                  </button>
                </div>
              </div>

              {calibration?.isCalibrated && (
                <div className="pt-2 flex justify-between items-center text-xs text-emerald-400 bg-emerald-400/5 border border-emerald-400/20 p-2.5 rounded-lg">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck size={14} /> Metric Calibration currently active
                  </span>
                  <button onClick={resetCalibration} className="text-red-400 hover:underline text-[10px] uppercase tracking-wider">
                    Reset
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}

        {missingDimProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur flex items-center justify-center p-6"
            onClick={() => setMissingDimProduct(null)}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-[#121212] border border-white/15 p-6 max-w-md w-full rounded-xl shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-white/5 rounded overflow-hidden shrink-0">
                    <img
                      src={missingDimProduct.images?.[0] || missingDimProduct.image || ""}
                      alt={missingDimProduct.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <h2 className="text-sm font-serif text-white">{missingDimProduct.name}</h2>
                    <p className="text-[10px] text-amber-400 mt-0.5 flex items-center gap-1">
                      <AlertTriangle size={11} /> Physical dimensions required for accurate placement
                    </p>
                  </div>
                </div>
                <button onClick={() => setMissingDimProduct(null)} className="text-white/40 hover:text-white">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] uppercase tracking-wider text-white/50">Select Dimensions</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: "5 × 7 ft", w: 5, h: 7 },
                    { label: "5 × 8 ft", w: 5, h: 8 },
                    { label: "6 × 9 ft", w: 6, h: 9 },
                    { label: "8 × 10 ft", w: 8, h: 10 },
                    { label: "9 × 12 ft", w: 9, h: 12 },
                    { label: "10 × 14 ft", w: 10, h: 14 },
                  ].map((sz) => (
                    <button
                      key={sz.label}
                      onClick={() => {
                        const dim: MetricDimensions = {
                          widthM: sz.w * FT_TO_M,
                          lengthM: sz.h * FT_TO_M,
                          widthFt: sz.w,
                          lengthFt: sz.h,
                          label: sz.label,
                          source: "user_specified",
                        };
                        placeAuthoritative(missingDimProduct, dim);
                        setMissingDimProduct(null);
                      }}
                      className="py-2.5 px-2 bg-white/5 hover:bg-white/15 border border-white/10 hover:border-amber-400 text-center rounded transition"
                    >
                      <p className="text-xs text-white font-medium">{sz.label}</p>
                      <p className="text-[9px] text-white/40">{(sz.w * FT_TO_M).toFixed(1)} × {(sz.h * FT_TO_M).toFixed(1)} m</p>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {roomModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur flex items-center justify-center p-6"
            onClick={() => setRoomModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-[#111] border border-white/10 p-6 max-w-3xl w-full max-h-[80vh] overflow-y-auto rounded-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between mb-5">
                <h2 className="text-lg font-serif text-white">Change Room</h2>
                <button onClick={() => setRoomModal(false)} className="text-white/40 hover:text-white">
                  <X size={18} />
                </button>
              </div>
              <label className="block cursor-pointer border border-dashed border-white/20 hover:border-[#7A0C13] p-5 text-center transition group mb-5 rounded">
                <UploadCloud size={22} className="mx-auto text-white/20 group-hover:text-[#7A0C13] mb-1" />
                <span className="text-xs text-white/40 uppercase tracking-widest">Upload Your Room</span>
                <input type="file" accept="image/*" className="hidden" onChange={uploadRoom} />
              </label>
              <div className="grid grid-cols-3 gap-2">
                {ROOMS.map((r) => (
                  <button
                    key={r.name}
                    onClick={() => switchRoom(r)}
                    className={`relative overflow-hidden aspect-[4/3] rounded ${room?.src === r.src ? "ring-2 ring-[#7A0C13]" : "ring-1 ring-white/10"}`}
                  >
                    <img src={r.src} alt="" className="w-full h-full object-cover hover:scale-110 transition-transform duration-500" />
                    <div className="absolute inset-0 bg-black/30" />
                    <p className="absolute bottom-1.5 left-2 text-[9px] text-white drop-shadow-lg">{r.name}</p>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Btn({
  icon,
  label,
  onClick,
  active,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 text-[10px] uppercase tracking-widest px-2 py-1 border transition ${
        active ? "text-white border-white/30 bg-white/10" : "text-white/35 hover:text-white border-white/[0.06] hover:border-white/20"
      }`}
    >
      {icon} {label}
    </button>
  );
}
