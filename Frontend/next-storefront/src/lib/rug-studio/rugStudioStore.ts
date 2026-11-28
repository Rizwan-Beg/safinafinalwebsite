/**
 * SAFINA RUG STUDIO — Zustand State Store
 * 
 * Central state management with undo/redo history, rug specifications,
 * wool yarn colour mappings, and multiple independent colour variations.
 * All variations share the same original uploaded image & extracted palette.
 */

import { create } from 'zustand';
import type { ColorCluster } from './kMeansClustering';
import type { ColorMapping, FringeConfig, RemapOptions } from './colorRemapping';
import {
  type RugDimensionsSpec,
  createDefaultRugDimensions,
} from './rugDimensions';
import { MATERIAL_PREFERENCES } from './woolYarnLibrary';

export type ToolMode =
  | 'select'
  | 'brush-add'
  | 'brush-remove'
  | 'rug-add'
  | 'rug-remove'
  | 'eyedropper'
  | 'pan';

export interface HistoryEntry {
  colorMappings: ColorMapping[];
  maskOverrides: Map<number, Float32Array>;
  fringeConfig: FringeConfig;
  description: string;
}

export interface RugVariation {
  id: string;
  name: string;
  createdAt: number;
  colorMappings: ColorMapping[];
  maskOverrides: Map<number, Float32Array>;
  fringeConfig: FringeConfig;
  dimensions: RugDimensionsSpec;
  materialPreference: string;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
}

export interface RugStudioState {
  // Shared original image data (never duplicated per variation)
  originalImage: HTMLImageElement | null;
  originalImageData: ImageData | null;
  previewImageData: ImageData | null;
  imageWidth: number;
  imageHeight: number;
  fileName: string;

  // Processing state
  isProcessing: boolean;
  processingMessage: string;

  // Shared extracted palette & segmentation masks
  clusters: ColorCluster[];
  assignments: Int32Array | null;
  rugMask: Uint8Array | null;
  rugAlphaMask: Float32Array | null;
  detachBackground: boolean;
  fringeMask: Uint8Array | null;
  fringeConfidence: 'high' | 'low';
  showMaskOverlay: boolean;
  numClusters: number;
  selectedClusterId: number | null;

  // Active variation's lightweight editing state
  colorMappings: ColorMapping[];
  maskOverrides: Map<number, Float32Array>;
  fringeConfig: FringeConfig;
  dimensions: RugDimensionsSpec;
  materialPreference: string;

  // Variations
  variations: RugVariation[];
  activeVariationId: string;

  // Remapping options
  remapOptions: RemapOptions;

  // Tool state
  toolMode: ToolMode;
  brushSize: number;
  zoom: number;
  panOffset: { x: number; y: number };

  // History (for active variation)
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];

  // Comparison
  showComparison: boolean;
  comparisonPosition: number; // 0-100 slider position

  // Actions
  setOriginalImage: (img: HTMLImageElement, data: ImageData, name: string) => void;
  setProcessing: (processing: boolean, message?: string) => void;
  setClusters: (clusters: ColorCluster[], assignments: Int32Array) => void;
  setRugMask: (mask: Uint8Array | null, alphaMask?: Float32Array | null) => void;
  setDetachBackground: (detach: boolean) => void;
  setFringeMask: (mask: Uint8Array | null, confidence?: 'high' | 'low') => void;
  toggleMaskOverlay: () => void;
  setNumClusters: (n: number) => void;
  selectCluster: (id: number | null) => void;
  addColorMapping: (mapping: ColorMapping) => void;
  removeColorMapping: (clusterId: number) => void;
  clearAllMappings: () => void;
  setMaskOverride: (clusterId: number, mask: Float32Array) => void;
  setFringeConfig: (cfg: Partial<FringeConfig>) => void;
  setDimensions: (dims: Partial<RugDimensionsSpec>) => void;
  setMaterialPreference: (material: string) => void;
  setToolMode: (mode: ToolMode) => void;
  setBrushSize: (size: number) => void;
  setZoom: (zoom: number) => void;
  setPanOffset: (offset: { x: number; y: number }) => void;
  setPreviewImageData: (data: ImageData) => void;
  setRemapOptions: (opts: Partial<RemapOptions>) => void;
  toggleComparison: () => void;
  setComparisonPosition: (pos: number) => void;
  undo: () => void;
  redo: () => void;
  pushHistory: (description: string) => void;
  resetAll: () => void;

  // Variation actions
  createVariation: (name?: string) => void;
  duplicateVariation: (variationId?: string) => void;
  renameVariation: (variationId: string, name: string) => void;
  switchVariation: (variationId: string) => void;
  deleteVariation: (variationId: string) => void;
  resetVariation: (variationId?: string) => void;
}

function cloneMap(map: Map<number, Float32Array>): Map<number, Float32Array> {
  const newMap = new Map<number, Float32Array>();
  map.forEach((v, k) => newMap.set(k, new Float32Array(v)));
  return newMap;
}

function cloneHistory(stack: HistoryEntry[]): HistoryEntry[] {
  return stack.map((entry) => ({
    colorMappings: entry.colorMappings.map((m) => ({ ...m })),
    maskOverrides: cloneMap(entry.maskOverrides),
    fringeConfig: { ...entry.fringeConfig },
    description: entry.description,
  }));
}

function createDefaultFringeConfig(): FringeConfig {
  return {
    enabled: false,
    colorOption: 'white',
    targetHex: '#F5F5F0',
  };
}

function createVariationId(): string {
  return `var-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createInitialVariation(name = 'Variation A'): RugVariation {
  return {
    id: createVariationId(),
    name,
    createdAt: Date.now(),
    colorMappings: [],
    maskOverrides: new Map(),
    fringeConfig: createDefaultFringeConfig(),
    dimensions: createDefaultRugDimensions(),
    materialPreference: MATERIAL_PREFERENCES[0],
    undoStack: [],
    redoStack: [],
  };
}

/** Snapshot the active workspace fields back into the variations array */
function syncActiveVariation(state: RugStudioState): RugVariation[] {
  return state.variations.map((v) =>
    v.id === state.activeVariationId
      ? {
          ...v,
          colorMappings: state.colorMappings,
          maskOverrides: state.maskOverrides,
          fringeConfig: state.fringeConfig,
          dimensions: state.dimensions,
          materialPreference: state.materialPreference,
          undoStack: state.undoStack,
          redoStack: state.redoStack,
        }
      : v
  );
}

const initialVar = createInitialVariation('Variation A');

export const useRugStudioStore = create<RugStudioState>((set, get) => ({
  // Initial state
  originalImage: null,
  originalImageData: null,
  previewImageData: null,
  imageWidth: 0,
  imageHeight: 0,
  fileName: '',
  isProcessing: false,
  processingMessage: '',
  clusters: [],
  assignments: null,
  rugMask: null,
  rugAlphaMask: null,
  detachBackground: false,
  fringeMask: null,
  fringeConfidence: 'low',
  showMaskOverlay: false,
  numClusters: 14,
  selectedClusterId: null,
  colorMappings: initialVar.colorMappings,
  maskOverrides: initialVar.maskOverrides,
  fringeConfig: initialVar.fringeConfig,
  dimensions: initialVar.dimensions,
  materialPreference: initialVar.materialPreference,
  variations: [initialVar],
  activeVariationId: initialVar.id,
  remapOptions: {
    luminancePreservation: 0.85,
    chromaticityStrength: 1.0,
    edgePreservation: 0.5,
    maskFeathering: 0.3,
  },
  toolMode: 'select',
  brushSize: 20,
  zoom: 1,
  panOffset: { x: 0, y: 0 },
  undoStack: [],
  redoStack: [],
  showComparison: false,
  comparisonPosition: 50,

  setOriginalImage: (img, data, name) => {
    const freshVar = createInitialVariation('Variation A');
    set({
      originalImage: img,
      originalImageData: data,
      imageWidth: data.width,
      imageHeight: data.height,
      fileName: name,
      clusters: [],
      assignments: null,
      rugMask: null,
      rugAlphaMask: null,
      detachBackground: false,
      fringeMask: null,
      fringeConfidence: 'low',
      showMaskOverlay: false,
      colorMappings: [],
      maskOverrides: new Map(),
      fringeConfig: createDefaultFringeConfig(),
      dimensions: createDefaultRugDimensions(),
      materialPreference: MATERIAL_PREFERENCES[0],
      variations: [freshVar],
      activeVariationId: freshVar.id,
      undoStack: [],
      redoStack: [],
      selectedClusterId: null,
      previewImageData: null,
      zoom: 1,
      panOffset: { x: 0, y: 0 },
    });
  },

  setProcessing: (processing, message = '') => set({
    isProcessing: processing,
    processingMessage: message,
  }),

  setClusters: (clusters, assignments) => set({ clusters, assignments }),
  setRugMask: (rugMask, rugAlphaMask) =>
    set((state) => ({
      rugMask,
      rugAlphaMask: rugAlphaMask !== undefined ? rugAlphaMask : state.rugAlphaMask,
    })),
  setDetachBackground: (detachBackground) => set({ detachBackground }),
  setFringeMask: (fringeMask, confidence) =>
    set((state) => ({
      fringeMask,
      fringeConfidence: confidence ?? state.fringeConfidence,
    })),
  toggleMaskOverlay: () => set((state) => ({ showMaskOverlay: !state.showMaskOverlay })),

  setNumClusters: (n) => set({ numClusters: Math.max(2, Math.min(20, n)) }),

  selectCluster: (id) => set({ selectedClusterId: id }),

  addColorMapping: (mapping) => {
    set((state) => {
      const existing = state.colorMappings.filter((m) => m.clusterId !== mapping.clusterId);
      const nextMappings = [...existing, mapping];
      const nextState = { ...state, colorMappings: nextMappings };
      return {
        colorMappings: nextMappings,
        variations: syncActiveVariation(nextState),
      };
    });
  },

  removeColorMapping: (clusterId) => {
    set((state) => {
      const nextMappings = state.colorMappings.filter((m) => m.clusterId !== clusterId);
      const nextState = { ...state, colorMappings: nextMappings };
      return {
        colorMappings: nextMappings,
        variations: syncActiveVariation(nextState),
      };
    });
  },

  clearAllMappings: () =>
    set((state) => {
      const emptyOverrides = new Map<number, Float32Array>();
      const nextState = { ...state, colorMappings: [], maskOverrides: emptyOverrides };
      return {
        colorMappings: [],
        maskOverrides: emptyOverrides,
        variations: syncActiveVariation(nextState),
      };
    }),

  setMaskOverride: (clusterId, mask) => {
    set((state) => {
      const newOverrides = new Map(state.maskOverrides);
      newOverrides.set(clusterId, mask);
      const nextState = { ...state, maskOverrides: newOverrides };
      return {
        maskOverrides: newOverrides,
        variations: syncActiveVariation(nextState),
      };
    });
  },

  setFringeConfig: (cfg) =>
    set((state) => {
      const nextFringe = { ...state.fringeConfig, ...cfg };
      const nextState = { ...state, fringeConfig: nextFringe };
      return {
        fringeConfig: nextFringe,
        variations: syncActiveVariation(nextState),
      };
    }),

  setDimensions: (dims) =>
    set((state) => {
      const nextDims = { ...state.dimensions, ...dims };
      const nextState = { ...state, dimensions: nextDims };
      return {
        dimensions: nextDims,
        variations: syncActiveVariation(nextState),
      };
    }),

  setMaterialPreference: (material) =>
    set((state) => {
      const nextState = { ...state, materialPreference: material };
      return {
        materialPreference: material,
        variations: syncActiveVariation(nextState),
      };
    }),

  setToolMode: (mode) => set({ toolMode: mode }),
  setBrushSize: (size) => set({ brushSize: Math.max(2, Math.min(100, size)) }),
  setZoom: (zoom) => set({ zoom: Math.max(0.1, Math.min(10, zoom)) }),
  setPanOffset: (offset) => set({ panOffset: offset }),
  setPreviewImageData: (data) => set({ previewImageData: data }),
  setRemapOptions: (opts) => set((state) => ({
    remapOptions: { ...state.remapOptions, ...opts },
  })),
  toggleComparison: () => set((state) => ({ showComparison: !state.showComparison })),
  setComparisonPosition: (pos) => set({ comparisonPosition: pos }),

  pushHistory: (description) => {
    const state = get();
    const entry: HistoryEntry = {
      colorMappings: state.colorMappings.map((m) => ({ ...m })),
      maskOverrides: cloneMap(state.maskOverrides),
      fringeConfig: { ...state.fringeConfig },
      description,
    };
    const nextUndo = [...state.undoStack, entry];
    const nextState = { ...state, undoStack: nextUndo, redoStack: [] };
    set({
      undoStack: nextUndo,
      redoStack: [],
      variations: syncActiveVariation(nextState),
    });
  },

  undo: () => {
    const state = get();
    if (state.undoStack.length === 0) return;

    const current: HistoryEntry = {
      colorMappings: state.colorMappings.map((m) => ({ ...m })),
      maskOverrides: cloneMap(state.maskOverrides),
      fringeConfig: { ...state.fringeConfig },
      description: 'current',
    };

    const prev = state.undoStack[state.undoStack.length - 1];
    const nextUndo = state.undoStack.slice(0, -1);
    const nextRedo = [...state.redoStack, current];
    const nextState = {
      ...state,
      colorMappings: prev.colorMappings,
      maskOverrides: prev.maskOverrides,
      fringeConfig: prev.fringeConfig,
      undoStack: nextUndo,
      redoStack: nextRedo,
    };
    set({
      colorMappings: prev.colorMappings,
      maskOverrides: prev.maskOverrides,
      fringeConfig: prev.fringeConfig,
      undoStack: nextUndo,
      redoStack: nextRedo,
      variations: syncActiveVariation(nextState),
    });
  },

  redo: () => {
    const state = get();
    if (state.redoStack.length === 0) return;

    const current: HistoryEntry = {
      colorMappings: state.colorMappings.map((m) => ({ ...m })),
      maskOverrides: cloneMap(state.maskOverrides),
      fringeConfig: { ...state.fringeConfig },
      description: 'current',
    };

    const next = state.redoStack[state.redoStack.length - 1];
    const nextUndo = [...state.undoStack, current];
    const nextRedo = state.redoStack.slice(0, -1);
    const nextState = {
      ...state,
      colorMappings: next.colorMappings,
      maskOverrides: next.maskOverrides,
      fringeConfig: next.fringeConfig,
      undoStack: nextUndo,
      redoStack: nextRedo,
    };
    set({
      colorMappings: next.colorMappings,
      maskOverrides: next.maskOverrides,
      fringeConfig: next.fringeConfig,
      undoStack: nextUndo,
      redoStack: nextRedo,
      variations: syncActiveVariation(nextState),
    });
  },

  resetAll: () => {
    const state = get();
    if (state.colorMappings.length > 0 || state.maskOverrides.size > 0 || state.fringeConfig.enabled) {
      get().pushHistory('Reset all');
    }
    const freshFringe = createDefaultFringeConfig();
    const emptyOverrides = new Map<number, Float32Array>();
    const nextState = {
      ...get(),
      colorMappings: [],
      maskOverrides: emptyOverrides,
      fringeConfig: freshFringe,
    };
    set({
      colorMappings: [],
      maskOverrides: emptyOverrides,
      fringeConfig: freshFringe,
      selectedClusterId: null,
      previewImageData: null,
      showComparison: false,
      variations: syncActiveVariation(nextState),
    });
  },

  // ============================================================
  // VARIATIONS MANAGEMENT
  // ============================================================
  createVariation: (name) => {
    const state = get();
    const synced = syncActiveVariation(state);
    const nextLetter = String.fromCharCode(65 + (synced.length % 26));
    const defaultName =
      name?.trim() ||
      (synced.length < 26 ? `Variation ${nextLetter}` : `Variation ${synced.length + 1}`);

    const newVar: RugVariation = {
      id: createVariationId(),
      name: defaultName,
      createdAt: Date.now(),
      colorMappings: [],
      maskOverrides: new Map(),
      fringeConfig: createDefaultFringeConfig(),
      // Inherit current dimensions & material preference as sensible starting point
      dimensions: { ...state.dimensions },
      materialPreference: state.materialPreference,
      undoStack: [],
      redoStack: [],
    };

    set({
      variations: [...synced, newVar],
      activeVariationId: newVar.id,
      colorMappings: newVar.colorMappings,
      maskOverrides: newVar.maskOverrides,
      fringeConfig: newVar.fringeConfig,
      dimensions: newVar.dimensions,
      materialPreference: newVar.materialPreference,
      undoStack: [],
      redoStack: [],
      selectedClusterId: null,
    });
  },

  duplicateVariation: (variationId) => {
    const state = get();
    const synced = syncActiveVariation(state);
    const targetId = variationId || state.activeVariationId;
    const source = synced.find((v) => v.id === targetId);
    if (!source) return;

    const copy: RugVariation = {
      id: createVariationId(),
      name: `${source.name} (Copy)`,
      createdAt: Date.now(),
      colorMappings: source.colorMappings.map((m) => ({
        ...m,
        targetRgb: { ...m.targetRgb },
        targetLab: { ...m.targetLab },
        yarnShade: m.yarnShade ? { ...m.yarnShade } : undefined,
      })),
      maskOverrides: cloneMap(source.maskOverrides),
      fringeConfig: { ...source.fringeConfig },
      dimensions: { ...source.dimensions },
      materialPreference: source.materialPreference,
      undoStack: cloneHistory(source.undoStack),
      redoStack: cloneHistory(source.redoStack),
    };

    set({
      variations: [...synced, copy],
      activeVariationId: copy.id,
      colorMappings: copy.colorMappings,
      maskOverrides: copy.maskOverrides,
      fringeConfig: copy.fringeConfig,
      dimensions: copy.dimensions,
      materialPreference: copy.materialPreference,
      undoStack: copy.undoStack,
      redoStack: copy.redoStack,
    });
  },

  renameVariation: (variationId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => ({
      variations: syncActiveVariation(state).map((v) =>
        v.id === variationId ? { ...v, name: trimmed } : v
      ),
    }));
  },

  switchVariation: (variationId) => {
    const state = get();
    if (variationId === state.activeVariationId) return;
    const synced = syncActiveVariation(state);
    const target = synced.find((v) => v.id === variationId);
    if (!target) return;

    set({
      variations: synced,
      activeVariationId: target.id,
      colorMappings: target.colorMappings,
      maskOverrides: target.maskOverrides,
      fringeConfig: target.fringeConfig,
      dimensions: target.dimensions,
      materialPreference: target.materialPreference,
      undoStack: target.undoStack,
      redoStack: target.redoStack,
    });
  },

  deleteVariation: (variationId) => {
    const state = get();
    const synced = syncActiveVariation(state);
    if (synced.length <= 1) return; // Keep at least one variation

    const remaining = synced.filter((v) => v.id !== variationId);
    if (state.activeVariationId === variationId) {
      const nextActive = remaining[0];
      set({
        variations: remaining,
        activeVariationId: nextActive.id,
        colorMappings: nextActive.colorMappings,
        maskOverrides: nextActive.maskOverrides,
        fringeConfig: nextActive.fringeConfig,
        dimensions: nextActive.dimensions,
        materialPreference: nextActive.materialPreference,
        undoStack: nextActive.undoStack,
        redoStack: nextActive.redoStack,
      });
    } else {
      set({ variations: remaining });
    }
  },

  resetVariation: (variationId) => {
    const state = get();
    const targetId = variationId || state.activeVariationId;
    if (targetId === state.activeVariationId) {
      get().resetAll();
      return;
    }

    const synced = syncActiveVariation(state);
    set({
      variations: synced.map((v) =>
        v.id === targetId
          ? {
              ...v,
              colorMappings: [],
              maskOverrides: new Map(),
              fringeConfig: createDefaultFringeConfig(),
              undoStack: [],
              redoStack: [],
            }
          : v
      ),
    });
  },
}));
