/**
 * SAFINA RUG STUDIO — Wool Yarn Colour Library (Modular Data Layer)
 *
 * IMPORTANT:
 * The shades in WOOL_YARN_SHADES are a SAMPLE / DEMO dataset for
 * development and preview purposes. They are NOT official Safina Carpets
 * production yarn inventory. Replace or load real Safina yarn shade
 * references into this module when ready.
 */

import { hexToRgb, rgbToLab, deltaE2000, type RGBColor } from './colorSpace';

/**
 * Editable / configurable colour family categories.
 */
export const WOOL_COLOUR_FAMILIES = [
  'Reds',
  'Burgundy & Maroon',
  'Terracotta',
  'Rust',
  'Orange',
  'Mustard & Gold',
  'Yellow',
  'Ivory',
  'Cream',
  'Beige',
  'Sand',
  'Camel',
  'Tan',
  'Brown',
  'Dark Brown',
  'Black',
  'Charcoal',
  'Light Grey',
  'Dark Grey',
  'Blues',
  'Navy',
  'Teal',
  'Turquoise',
  'Greens',
  'Olive',
  'Sage',
  'Emerald',
  'Purple',
  'Lavender',
  'Dusty Pink',
] as const;

export type WoolColourFamily = (typeof WOOL_COLOUR_FAMILIES)[number];

export interface WoolYarnShadeInput {
  id: string;
  name: string;
  code: string;
  hex: string;
  family: WoolColourFamily;
  material: string;
  available: boolean;
  isSample?: boolean;
  swatchImageUrl?: string;
  notes?: string;
}

export interface WoolYarnShade extends WoolYarnShadeInput {
  rgb: RGBColor;
  isSample: boolean;
}

/**
 * Lightweight reference stored inside ColorMapping and Variations
 * so designs always remain linked to a valid yarn shade ID.
 */
export interface WoolYarnShadeRef {
  id: string;
  name: string;
  code: string;
  hex: string;
  family: WoolColourFamily;
  material: string;
  isSample: boolean;
}

export const YARN_LIBRARY_META = {
  isSampleDataset: true,
  label: 'Sample Wool Yarn Palette (Demo)',
  notice:
    'These wool yarn shades are sample/demo colours for studio preview. Replace with official Safina Carpets yarn inventory codes before production.',
};

export const MATERIAL_PREFERENCES = [
  '100% New Zealand Wool',
  '100% Hand-Spun Wool',
  'Wool & Mulberry Silk Blend',
  '100% Pure Mulberry Silk',
] as const;

function buildShade(input: WoolYarnShadeInput): WoolYarnShade {
  const normalizedHex = (input.hex.startsWith('#') ? input.hex : `#${input.hex}`).toUpperCase();
  return {
    ...input,
    hex: normalizedHex,
    rgb: hexToRgb(normalizedHex),
    isSample: input.isSample ?? true,
  };
}

/**
 * Editable sample wool yarn dataset covering traditional Persian, Oriental,
 * Mughal-inspired, floral, and modern rug palettes (light & dark tones per family).
 * All entries are clearly flagged `isSample: true` and use `SMP-` demo codes.
 */
const RAW_SAMPLE_SHADES: WoolYarnShadeInput[] = [
  // Reds
  { id: 'smp-red-01', name: 'Soft Poppy Red (Sample)', code: 'SMP-RD01', hex: '#C64B46', family: 'Reds', material: '100% New Zealand Wool', available: true },
  { id: 'smp-red-02', name: 'Madder Crimson (Sample)', code: 'SMP-RD02', hex: '#9E2427', family: 'Reds', material: '100% New Zealand Wool', available: true },
  { id: 'smp-red-03', name: 'Heriz Brick Red (Sample)', code: 'SMP-RD03', hex: '#882924', family: 'Reds', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-red-04', name: 'Deep Carmine (Sample)', code: 'SMP-RD04', hex: '#73191D', family: 'Reds', material: 'Wool & Mulberry Silk Blend', available: true },

  // Burgundy & Maroon
  { id: 'smp-brg-01', name: 'Spiced Claret (Sample)', code: 'SMP-BG01', hex: '#7A2530', family: 'Burgundy & Maroon', material: '100% New Zealand Wool', available: true },
  { id: 'smp-brg-02', name: 'Royal Burgundy (Sample)', code: 'SMP-BG02', hex: '#631724', family: 'Burgundy & Maroon', material: '100% New Zealand Wool', available: true },
  { id: 'smp-brg-03', name: 'Persian Maroon (Sample)', code: 'SMP-BG03', hex: '#52141E', family: 'Burgundy & Maroon', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-brg-04', name: 'Dark Oxblood (Sample)', code: 'SMP-BG04', hex: '#3D0F16', family: 'Burgundy & Maroon', material: 'Wool & Mulberry Silk Blend', available: true },

  // Terracotta
  { id: 'smp-ter-01', name: 'Sunlit Clay (Sample)', code: 'SMP-TR01', hex: '#CA7A5C', family: 'Terracotta', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-ter-02', name: 'Warm Terracotta (Sample)', code: 'SMP-TR02', hex: '#B45B3E', family: 'Terracotta', material: '100% New Zealand Wool', available: true },
  { id: 'smp-ter-03', name: 'Kiln Sienna (Sample)', code: 'SMP-TR03', hex: '#9A4831', family: 'Terracotta', material: '100% New Zealand Wool', available: true },

  // Rust
  { id: 'smp-rst-01', name: 'Amber Rust (Sample)', code: 'SMP-RS01', hex: '#B55732', family: 'Rust', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-rst-02', name: 'Burnished Copper Rust (Sample)', code: 'SMP-RS02', hex: '#943F24', family: 'Rust', material: '100% New Zealand Wool', available: true },
  { id: 'smp-rst-03', name: 'Deep Iron Oxide (Sample)', code: 'SMP-RS03', hex: '#6E2D1A', family: 'Rust', material: '100% Hand-Spun Wool', available: true },

  // Orange
  { id: 'smp-org-01', name: 'Soft Apricot Spice (Sample)', code: 'SMP-OR01', hex: '#DF915A', family: 'Orange', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-org-02', name: 'Mughal Persimmon (Sample)', code: 'SMP-OR02', hex: '#CC6B34', family: 'Orange', material: '100% New Zealand Wool', available: true },
  { id: 'smp-org-03', name: 'Burnt Tangerine (Sample)', code: 'SMP-OR03', hex: '#AF5222', family: 'Orange', material: '100% Hand-Spun Wool', available: true },

  // Mustard & Gold
  { id: 'smp-mgl-01', name: 'Champagne Gold (Sample)', code: 'SMP-MG01', hex: '#D6B97A', family: 'Mustard & Gold', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-mgl-02', name: 'Antique Mughal Gold (Sample)', code: 'SMP-MG02', hex: '#BA9147', family: 'Mustard & Gold', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-mgl-03', name: 'Saffron Mustard (Sample)', code: 'SMP-MG03', hex: '#C28D2E', family: 'Mustard & Gold', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-mgl-04', name: 'Burnished Brass (Sample)', code: 'SMP-MG04', hex: '#8F6A2B', family: 'Mustard & Gold', material: '100% New Zealand Wool', available: true },

  // Yellow
  { id: 'smp-yel-01', name: 'Pale Buttercream (Sample)', code: 'SMP-YL01', hex: '#EAD796', family: 'Yellow', material: '100% New Zealand Wool', available: true },
  { id: 'smp-yel-02', name: 'Turmeric Ochre (Sample)', code: 'SMP-YL02', hex: '#D6AF49', family: 'Yellow', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-yel-03', name: 'Deep Marigold (Sample)', code: 'SMP-YL03', hex: '#B88B28', family: 'Yellow', material: '100% New Zealand Wool', available: true },

  // Ivory
  { id: 'smp-ivo-01', name: 'Pure Porcelain Ivory (Sample)', code: 'SMP-IV01', hex: '#F4F0E5', family: 'Ivory', material: '100% New Zealand Wool', available: true },
  { id: 'smp-ivo-02', name: 'Antique Ivory (Sample)', code: 'SMP-IV02', hex: '#EAE2CE', family: 'Ivory', material: '100% New Zealand Wool', available: true },
  { id: 'smp-ivo-03', name: 'Heirloom Chalk (Sample)', code: 'SMP-IV03', hex: '#E0D7C2', family: 'Ivory', material: '100% Hand-Spun Wool', available: true },

  // Cream
  { id: 'smp-crm-01', name: 'Silk Milk Cream (Sample)', code: 'SMP-CR01', hex: '#F2E9D5', family: 'Cream', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-crm-02', name: 'Natural Fleece Cream (Sample)', code: 'SMP-CR02', hex: '#E6DAC0', family: 'Cream', material: '100% New Zealand Wool', available: true },
  { id: 'smp-crm-03', name: 'Toasted Almond Cream (Sample)', code: 'SMP-CR03', hex: '#D8C9AA', family: 'Cream', material: '100% Hand-Spun Wool', available: true },

  // Beige
  { id: 'smp-bge-01', name: 'Soft Linen Beige (Sample)', code: 'SMP-BJ01', hex: '#D8CCB8', family: 'Beige', material: '100% New Zealand Wool', available: true },
  { id: 'smp-bge-02', name: 'Warm Oatmeal Beige (Sample)', code: 'SMP-BJ02', hex: '#C6B79E', family: 'Beige', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-bge-03', name: 'Mushroom Taupe Beige (Sample)', code: 'SMP-BJ03', hex: '#AD9B82', family: 'Beige', material: '100% New Zealand Wool', available: true },

  // Sand
  { id: 'smp-snd-01', name: 'Pale Dune Sand (Sample)', code: 'SMP-SD01', hex: '#DFCFAF', family: 'Sand', material: '100% New Zealand Wool', available: true },
  { id: 'smp-snd-02', name: 'Desert Sandstone (Sample)', code: 'SMP-SD02', hex: '#CCB790', family: 'Sand', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-snd-03', name: 'Weathered Ochre Sand (Sample)', code: 'SMP-SD03', hex: '#B39B73', family: 'Sand', material: '100% New Zealand Wool', available: true },

  // Camel
  { id: 'smp-cml-01', name: 'Light Camel Hair (Sample)', code: 'SMP-CM01', hex: '#C9A77D', family: 'Camel', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-cml-02', name: 'Classic Camel (Sample)', code: 'SMP-CM02', hex: '#B08A5E', family: 'Camel', material: '100% New Zealand Wool', available: true },
  { id: 'smp-cml-03', name: 'Rich Toasted Camel (Sample)', code: 'SMP-CM03', hex: '#946E45', family: 'Camel', material: '100% New Zealand Wool', available: true },

  // Tan
  { id: 'smp-tan-01', name: 'Warm Wheat Tan (Sample)', code: 'SMP-TN01', hex: '#C8A986', family: 'Tan', material: '100% New Zealand Wool', available: true },
  { id: 'smp-tan-02', name: 'Saddle Tan (Sample)', code: 'SMP-TN02', hex: '#A67C52', family: 'Tan', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-tan-03', name: 'Deep Cognac Tan (Sample)', code: 'SMP-TN03', hex: '#8A5F39', family: 'Tan', material: '100% New Zealand Wool', available: true },

  // Brown
  { id: 'smp-brn-01', name: 'Cinnamon Bark (Sample)', code: 'SMP-BR01', hex: '#7D5438', family: 'Brown', material: '100% New Zealand Wool', available: true },
  { id: 'smp-brn-02', name: 'Chestnut Umber (Sample)', code: 'SMP-BR02', hex: '#63402A', family: 'Brown', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-brn-03', name: 'Roasted Walnut (Sample)', code: 'SMP-BR03', hex: '#4F3220', family: 'Brown', material: '100% New Zealand Wool', available: true },

  // Dark Brown
  { id: 'smp-dbr-01', name: 'Bitter Chocolate (Sample)', code: 'SMP-DB01', hex: '#3D271C', family: 'Dark Brown', material: '100% New Zealand Wool', available: true },
  { id: 'smp-dbr-02', name: 'Espresso Bean (Sample)', code: 'SMP-DB02', hex: '#2B1B13', family: 'Dark Brown', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-dbr-03', name: 'Deep Peat Brown (Sample)', code: 'SMP-DB03', hex: '#211610', family: 'Dark Brown', material: '100% New Zealand Wool', available: true },

  // Black
  { id: 'smp-blk-01', name: 'Soft Lampblack (Sample)', code: 'SMP-BK01', hex: '#242424', family: 'Black', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-blk-02', name: 'Obsidian Wool (Sample)', code: 'SMP-BK02', hex: '#181818', family: 'Black', material: '100% New Zealand Wool', available: true },
  { id: 'smp-blk-03', name: 'Jet Ink Black (Sample)', code: 'SMP-BK03', hex: '#111111', family: 'Black', material: 'Wool & Mulberry Silk Blend', available: true },

  // Charcoal
  { id: 'smp-chr-01', name: 'Smoked Charcoal (Sample)', code: 'SMP-CH01', hex: '#434547', family: 'Charcoal', material: '100% New Zealand Wool', available: true },
  { id: 'smp-chr-02', name: 'Graphite Slate (Sample)', code: 'SMP-CH02', hex: '#333638', family: 'Charcoal', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-chr-03', name: 'Basalt Anthracite (Sample)', code: 'SMP-CH03', hex: '#292B2D', family: 'Charcoal', material: '100% New Zealand Wool', available: true },

  // Light Grey
  { id: 'smp-lgr-01', name: 'Silver Mist (Sample)', code: 'SMP-LG01', hex: '#D3D3CF', family: 'Light Grey', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-lgr-02', name: 'Pebble Dove Grey (Sample)', code: 'SMP-LG02', hex: '#B8B8B2', family: 'Light Grey', material: '100% New Zealand Wool', available: true },
  { id: 'smp-lgr-03', name: 'Warm Stone Grey (Sample)', code: 'SMP-LG03', hex: '#A4A099', family: 'Light Grey', material: '100% Hand-Spun Wool', available: true },

  // Dark Grey
  { id: 'smp-dgr-01', name: 'Pewter Ash (Sample)', code: 'SMP-DG01', hex: '#777978', family: 'Dark Grey', material: '100% New Zealand Wool', available: true },
  { id: 'smp-dgr-02', name: 'Iron Storm Grey (Sample)', code: 'SMP-DG02', hex: '#5D6061', family: 'Dark Grey', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-dgr-03', name: 'Deep Slate Grey (Sample)', code: 'SMP-DG03', hex: '#4B4E50', family: 'Dark Grey', material: '100% New Zealand Wool', available: true },

  // Blues
  { id: 'smp-blu-01', name: 'Powdered Wedgewood (Sample)', code: 'SMP-BL01', hex: '#86A3B8', family: 'Blues', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-blu-02', name: 'Slate Denim Blue (Sample)', code: 'SMP-BL02', hex: '#52738E', family: 'Blues', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-blu-03', name: 'Persian Cobalt (Sample)', code: 'SMP-BL03', hex: '#2E5378', family: 'Blues', material: '100% New Zealand Wool', available: true },
  { id: 'smp-blu-04', name: 'Royal Sapphire (Sample)', code: 'SMP-BL04', hex: '#223E66', family: 'Blues', material: '100% New Zealand Wool', available: true },

  // Navy
  { id: 'smp-nvy-01', name: 'Heritage Indigo Navy (Sample)', code: 'SMP-NV01', hex: '#243654', family: 'Navy', material: '100% New Zealand Wool', available: true },
  { id: 'smp-nvy-02', name: 'Deep Persian Navy (Sample)', code: 'SMP-NV02', hex: '#1A2742', family: 'Navy', material: '100% New Zealand Wool', available: true },
  { id: 'smp-nvy-03', name: 'Midnight Ink Navy (Sample)', code: 'SMP-NV03', hex: '#121B2E', family: 'Navy', material: '100% Hand-Spun Wool', available: true },

  // Teal
  { id: 'smp-tel-01', name: 'Soft Seafoam Teal (Sample)', code: 'SMP-TL01', hex: '#5C8D8D', family: 'Teal', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-tel-02', name: 'Peacock Teal (Sample)', code: 'SMP-TL02', hex: '#24626A', family: 'Teal', material: '100% New Zealand Wool', available: true },
  { id: 'smp-tel-03', name: 'Deep Petrol Teal (Sample)', code: 'SMP-TL03', hex: '#18474E', family: 'Teal', material: '100% Hand-Spun Wool', available: true },

  // Turquoise
  { id: 'smp-trq-01', name: 'Pale Persian Turquoise (Sample)', code: 'SMP-TQ01', hex: '#7DC2C0', family: 'Turquoise', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-trq-02', name: 'Isfahan Turquoise (Sample)', code: 'SMP-TQ02', hex: '#38989B', family: 'Turquoise', material: '100% New Zealand Wool', available: true },
  { id: 'smp-trq-03', name: 'Deep Lagoon Turquoise (Sample)', code: 'SMP-TQ03', hex: '#23757A', family: 'Turquoise', material: '100% New Zealand Wool', available: false, notes: 'Seasonal dye lot (sample)' },

  // Greens
  { id: 'smp-grn-01', name: 'Pistachio Meadow (Sample)', code: 'SMP-GN01', hex: '#8FA77E', family: 'Greens', material: '100% New Zealand Wool', available: true },
  { id: 'smp-grn-02', name: 'Mughal Leaf Green (Sample)', code: 'SMP-GN02', hex: '#4B6B4A', family: 'Greens', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-grn-03', name: 'Forest Pine Green (Sample)', code: 'SMP-GN03', hex: '#264332', family: 'Greens', material: '100% New Zealand Wool', available: true },

  // Olive
  { id: 'smp-olv-01', name: 'Pale Lichen Olive (Sample)', code: 'SMP-OL01', hex: '#94986E', family: 'Olive', material: '100% Hand-Spun Wool', available: true },
  { id: 'smp-olv-02', name: 'Tuscan Olive (Sample)', code: 'SMP-OL02', hex: '#6A6E40', family: 'Olive', material: '100% New Zealand Wool', available: true },
  { id: 'smp-olv-03', name: 'Deep Moss Olive (Sample)', code: 'SMP-OL03', hex: '#484D28', family: 'Olive', material: '100% New Zealand Wool', available: true },

  // Sage
  { id: 'smp-sge-01', name: 'Misty Celadon Sage (Sample)', code: 'SMP-SG01', hex: '#AEBCA9', family: 'Sage', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-sge-02', name: 'Herbaceous Sage (Sample)', code: 'SMP-SG02', hex: '#7E9078', family: 'Sage', material: '100% New Zealand Wool', available: true },
  { id: 'smp-sge-03', name: 'Deep Eucalyptus Sage (Sample)', code: 'SMP-SG03', hex: '#5A6D57', family: 'Sage', material: '100% Hand-Spun Wool', available: true },

  // Emerald
  { id: 'smp-emr-01', name: 'Soft Jade Emerald (Sample)', code: 'SMP-EM01', hex: '#4E8B6E', family: 'Emerald', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-emr-02', name: 'Jewel Emerald (Sample)', code: 'SMP-EM02', hex: '#216A4C', family: 'Emerald', material: '100% New Zealand Wool', available: true },
  { id: 'smp-emr-03', name: 'Deep Malachite (Sample)', code: 'SMP-EM03', hex: '#154B35', family: 'Emerald', material: 'Wool & Mulberry Silk Blend', available: false, notes: 'Limited batch (sample)' },

  // Purple
  { id: 'smp-prp-01', name: 'Muted Mulberry Plum (Sample)', code: 'SMP-PR01', hex: '#734B69', family: 'Purple', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-prp-02', name: 'Royal Aubergine (Sample)', code: 'SMP-PR02', hex: '#4F2B46', family: 'Purple', material: '100% New Zealand Wool', available: true },
  { id: 'smp-prp-03', name: 'Deep Fig Violet (Sample)', code: 'SMP-PR03', hex: '#381B33', family: 'Purple', material: '100% Hand-Spun Wool', available: true },

  // Lavender
  { id: 'smp-lav-01', name: 'Pale Wisteria (Sample)', code: 'SMP-LV01', hex: '#BFB2C9', family: 'Lavender', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-lav-02', name: 'Heather Lavender (Sample)', code: 'SMP-LV02', hex: '#9582A3', family: 'Lavender', material: '100% New Zealand Wool', available: true },
  { id: 'smp-lav-03', name: 'Dusky Lilac Slate (Sample)', code: 'SMP-LV03', hex: '#736182', family: 'Lavender', material: '100% Hand-Spun Wool', available: false, notes: 'Temporarily out of stock (sample)' },

  // Dusty Pink
  { id: 'smp-dpk-01', name: 'Blush Petal Rose (Sample)', code: 'SMP-DP01', hex: '#D8B2B0', family: 'Dusty Pink', material: 'Wool & Mulberry Silk Blend', available: true },
  { id: 'smp-dpk-02', name: 'Antique Dusty Rose (Sample)', code: 'SMP-DP02', hex: '#B98382', family: 'Dusty Pink', material: '100% New Zealand Wool', available: true },
  { id: 'smp-dpk-03', name: 'Muted Mauve Rose (Sample)', code: 'SMP-DP03', hex: '#966163', family: 'Dusty Pink', material: '100% Hand-Spun Wool', available: true },
];

export const WOOL_YARN_SHADES: WoolYarnShade[] = RAW_SAMPLE_SHADES.map(buildShade);

export function toWoolYarnShadeRef(shade: WoolYarnShade): WoolYarnShadeRef {
  return {
    id: shade.id,
    name: shade.name,
    code: shade.code,
    hex: shade.hex,
    family: shade.family,
    material: shade.material,
    isSample: shade.isSample,
  };
}

export function getWoolShadeById(
  id: string,
  shades: WoolYarnShade[] = WOOL_YARN_SHADES
): WoolYarnShade | undefined {
  return shades.find((s) => s.id === id);
}

export interface WoolShadeFilter {
  query?: string;
  family?: WoolColourFamily | 'All';
  availableOnly?: boolean;
}

export function filterWoolShades(
  filter: WoolShadeFilter,
  shades: WoolYarnShade[] = WOOL_YARN_SHADES
): WoolYarnShade[] {
  const q = (filter.query || '').trim().toLowerCase();
  const fam = filter.family || 'All';

  return shades.filter((shade) => {
    if (filter.availableOnly && !shade.available) return false;
    if (fam !== 'All' && shade.family !== fam) return false;
    if (q) {
      const matchesName = shade.name.toLowerCase().includes(q);
      const matchesCode = shade.code.toLowerCase().includes(q);
      const matchesFamily = shade.family.toLowerCase().includes(q);
      const matchesMaterial = shade.material.toLowerCase().includes(q);
      if (!matchesName && !matchesCode && !matchesFamily && !matchesMaterial) return false;
    }
    return true;
  });
}

/**
 * Find the perceptually closest available wool yarn shades to a given HEX colour
 * using CIEDE2000 colour distance.
 */
export function findClosestWoolShades(
  hex: string,
  limit: number = 5,
  onlyAvailable: boolean = true,
  shades: WoolYarnShade[] = WOOL_YARN_SHADES
): Array<{ shade: WoolYarnShade; deltaE: number }> {
  const rgb = hexToRgb(hex);
  const targetLab = rgbToLab(rgb.r, rgb.g, rgb.b);

  const candidates = onlyAvailable ? shades.filter((s) => s.available) : shades;

  return candidates
    .map((shade) => {
      const shadeLab = rgbToLab(shade.rgb.r, shade.rgb.g, shade.rgb.b);
      return {
        shade,
        deltaE: deltaE2000(targetLab, shadeLab),
      };
    })
    .sort((a, b) => a.deltaE - b.deltaE)
    .slice(0, limit);
}
