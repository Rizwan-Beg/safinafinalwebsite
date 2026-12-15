/**
 * Etsy Listings CSV Parser & Smart Rug Attribute Classifier
 *
 * Parses standard Etsy Shop Manager CSV exports (EtsyListingsDownload.csv)
 * and maps title, tags, materials, variations, and image URLs into
 * Safina Carpets Medusa product fields & metadata.
 */

export interface ParsedEtsyRug {
  rowIndex: number;
  title: string;
  handle: string;
  description: string;
  price: number;
  currency: string;
  quantity: number;
  sku: string;
  tags: string[];
  rawMaterials: string[];
  images: string[];
  sizes: string[];
  // Safina storefront filter metadata
  material: string;
  technique: string;
  shape: string;
  pattern: string;
  colors: string[];
  rooms: string[];
  alreadyExists?: boolean;
  matchReason?: string;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted newlines and escaped quotes.
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function slugify(input: string, fallbackIndex: number): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return base || `etsy-rug-${fallbackIndex}`;
}

function splitCommaList(val?: string): string[] {
  if (!val) return [];
  return val
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function detectMaterial(materials: string[], corpus: string): string {
  const combined = `${materials.join(" ")} ${corpus}`.toLowerCase();
  const hasWool = /\bwool\b/.test(combined);
  const hasSilk = /\bsilk\b/.test(combined);
  if (hasWool && hasSilk) return "Blend";
  if (hasSilk) return "Silk";
  if (hasWool) return "Wool";
  if (/\bcotton\b/.test(combined)) return "Cotton";
  if (/\bjute\b|\bhemp\b|\bsisal\b/.test(combined)) return "Jute";
  if (/\bviscose\b|\bpoly\w*\b|\bacrylic\b|\bnylon\b/.test(combined)) return "Synthetic";
  return "Wool";
}

function detectTechnique(corpus: string): string {
  const c = corpus.toLowerCase();
  if (/hand[\s-]*knotted|handknotted/.test(c)) return "Hand-Knotted";
  if (/hand[\s-]*tufted|handtufted/.test(c)) return "Hand-Tufted";
  if (/kilim|flat[\s-]*weave|flatweave|dhurrie|soumak/.test(c)) return "Flatweave";
  if (/hand[\s-]*loom|handloom/.test(c)) return "Handloom";
  if (/machine[\s-]*made|power[\s-]*loom/.test(c)) return "Machine-Made";
  return "Hand-Knotted";
}

function detectShape(corpus: string): string {
  const c = corpus.toLowerCase();
  if (/\brunner\b/.test(c)) return "Runner";
  if (/\bround\b|\bcircle\b|\bcircular\b/.test(c)) return "Round";
  if (/\bsquare\b/.test(c)) return "Square";
  if (/\boval\b/.test(c)) return "Oval";
  return "Rectangle";
}

function detectPattern(corpus: string): string {
  const c = corpus.toLowerCase();
  if (/\bmodern\b|\babstract\b|\bcontemporary\b/.test(c)) return "Modern";
  if (/\btribal\b|\bboucherouite\b|\bkazak\b/.test(c)) return "Tribal";
  if (/\bgeometric\b|\bmoroccan\b|\btrellis\b|\bchevron\b/.test(c)) return "Geometric";
  if (/\bfloral\b|\bflower\b|\bbotanical\b|\bgarden\b/.test(c)) return "Floral";
  if (/\bsolid\b|\bplain\b|\bminimalist\b/.test(c)) return "Solid";
  if (/\btraditional\b|\bpersian\b|\boriental\b|\bmughal\b|\bkashan\b|\bheriz\b|\btabriz\b|\bisphahan\b|\bisfahan\b|\boushak\b/.test(c)) {
    return "Traditional";
  }
  return "Traditional";
}

function detectColors(corpus: string): string[] {
  const c = corpus.toLowerCase();
  const rules: Array<[string, RegExp]> = [
    ["Red", /\b(red|crimson|scarlet|burgundy|maroon|rust|terracotta|ruby)\b/],
    ["Blue", /\b(blue|navy|indigo|cobalt|teal|turquoise|sky|denim)\b/],
    ["Beige", /\b(beige|ivory|cream|oatmeal|sand|taupe|camel|tan|ecru)\b/],
    ["Green", /\b(green|sage|olive|emerald|forest|mint|jade)\b/],
    ["Black", /\b(black|charcoal|ebony|obsidian)\b/],
    ["White", /\b(white|snow|chalk)\b/],
    ["Grey", /\b(grey|gray|silver|slate|ash)\b/],
    ["Brown", /\b(brown|chocolate|espresso|walnut|chestnut|umber)\b/],
    ["Pink", /\b(pink|rose|blush|mauve|coral)\b/],
    ["Multi", /\b(multi|multicolor|multicolour|colorful|rainbow)\b/],
  ];

  const found: string[] = [];
  for (const [label, regex] of rules) {
    if (regex.test(c)) found.push(label);
  }
  return found.length > 0 ? found : ["Multi"];
}

function detectRooms(corpus: string): string[] {
  const c = corpus.toLowerCase();
  const rules: Array<[string, RegExp]> = [
    ["Living Room", /\bliving\s*room\b|\blounge\b/],
    ["Bedroom", /\bbedroom\b|\bmaster\s*room\b/],
    ["Hallway", /\bhallway\b|\bentryway\b|\bfoyer\b|\brunner\b/],
    ["Dining Room", /\bdining\s*room\b|\bdining\b/],
    ["Office", /\boffice\b|\bstudy\b/],
    ["Outdoor", /\boutdoor\b|\bpatio\b/],
  ];
  const found: string[] = [];
  for (const [label, regex] of rules) {
    if (regex.test(c)) found.push(label);
  }
  return found;
}

function normalizeSizeLabel(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/\s*(ft|feet)\.?/gi, "")
    .replace(/'/g, "")
    .replace(/\s+/g, "")
    .trim();
}

function detectSizes(
  var1Name: string,
  var1Vals: string,
  var2Name: string,
  var2Vals: string,
  corpus: string
): string[] {
  if (/size|dimension/i.test(var1Name) && var1Vals) {
    const vals = Array.from(new Set(splitCommaList(var1Vals).map(normalizeSizeLabel).filter(Boolean)));
    if (vals.length > 0) return vals;
  }
  if (/size|dimension/i.test(var2Name) && var2Vals) {
    const vals = Array.from(new Set(splitCommaList(var2Vals).map(normalizeSizeLabel).filter(Boolean)));
    if (vals.length > 0) return vals;
  }

  // Extract patterns like "8x10", "8 x 10 ft", "5'x8'" from title/tags and deduplicate
  const matches = corpus.match(/\b\d{1,2}(?:\.\d+)?\s*(?:'|ft)?\s*[x×]\s*\d{1,2}(?:\.\d+)?\s*(?:'|ft|cm)?\b/gi);
  if (matches && matches.length > 0) {
    const unique = Array.from(new Set(matches.map(normalizeSizeLabel).filter(Boolean)));
    return unique.slice(0, 5);
  }

  return ["Standard"];
}

export function generateSafinaSku(
  technique: string,
  size: string,
  pattern: string,
  seq: number,
  corpus = ""
): string {
  const techMap: Record<string, string> = {
    "hand-knotted": "HK",
    "hand-tufted": "HT",
    flatweave: "FW",
    handloom: "HL",
    "machine-made": "MM",
  };
  const techCode = techMap[String(technique || "").toLowerCase()] || "HK";

  const sizeDigits = String(size || "")
    .replace(/[^0-9]/g, "")
    .slice(0, 4);
  const sizeCode = sizeDigits || "STD";

  const patLower = String(pattern || "").toLowerCase();
  const isPersian = /persian|mughal|tabriz|kashan|isfahan|heriz|nain|qum|kerman|mashad/i.test(
    corpus
  );
  let patCode = "T";
  if (patLower === "persian" || (patLower === "traditional" && isPersian)) patCode = "P";
  else if (patLower === "traditional") patCode = "T";
  else if (patLower === "tribal") patCode = "TR";
  else if (patLower === "geometric") patCode = "G";
  else if (patLower === "floral") patCode = "F";
  else if (patLower === "modern") patCode = "M";
  else if (patLower === "solid") patCode = "S";

  return `${techCode}${sizeCode}${patCode}${seq}`;
}

export function parseEtsyListingsCsv(rawCsv: string): ParsedEtsyRug[] {
  const rows = parseCsvRows(rawCsv);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toUpperCase().trim());
  const colIndex = (name: string) => headers.indexOf(name);

  const getVal = (row: string[], ...candidates: string[]) => {
    for (const c of candidates) {
      const idx = colIndex(c);
      if (idx !== -1 && row[idx] !== undefined) return row[idx];
    }
    return "";
  };

  const results: ParsedEtsyRug[] = [];
  const usedHandles = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const title = getVal(row, "TITLE");
    if (!title) continue;

    const description = getVal(row, "DESCRIPTION");
    const rawPriceNum = parseFloat(getVal(row, "PRICE").replace(/[^0-9.]/g, "")) || 0;
    const rawCurrency = (getVal(row, "CURRENCY_CODE", "CURRENCY") || "USD").toUpperCase();
    const fxToInr: Record<string, number> = {
      USD: Number(process.env.USD_TO_INR_RATE) || 85,
      EUR: 92,
      GBP: 107,
      AUD: 56,
      CAD: 62,
      AED: 23,
      SAR: 22.6,
      INR: 1,
    };
    const rate = fxToInr[rawCurrency] ?? 85;
    const priceNum = Math.round(rawPriceNum * rate);
    const currency = "inr";
    const quantity = parseInt(getVal(row, "QUANTITY") || "1", 10) || 1;
    const rawSku = getVal(row, "SKU");
    const tags = splitCommaList(getVal(row, "TAGS"));
    const rawMaterials = splitCommaList(getVal(row, "MATERIALS"));

    const images: string[] = [];
    for (let imgN = 1; imgN <= 10; imgN++) {
      const url = getVal(row, `IMAGE${imgN}`);
      if (url && /^https?:\/\//i.test(url)) {
        images.push(url);
      }
    }

    const var1Name = getVal(row, "VARIATION 1 NAME", "VARIATION 1 TYPE");
    const var1Vals = getVal(row, "VARIATION 1 VALUES");
    const var2Name = getVal(row, "VARIATION 2 NAME", "VARIATION 2 TYPE");
    const var2Vals = getVal(row, "VARIATION 2 VALUES");

    const corpus = `${title} ${tags.join(" ")} ${description}`;

    const customMaterial = getVal(row, "CUSTOM_MATERIAL");
    const customTechnique = getVal(row, "CUSTOM_TECHNIQUE");
    const customShape = getVal(row, "CUSTOM_SHAPE");
    const customPattern = getVal(row, "CUSTOM_PATTERN");
    const customColors = splitCommaList(getVal(row, "CUSTOM_COLORS"));

    const sizes = detectSizes(var1Name, var1Vals, var2Name, var2Vals, corpus);
    const material = customMaterial || detectMaterial(rawMaterials, corpus);
    const technique = customTechnique || detectTechnique(corpus);
    const shape = customShape || detectShape(corpus);
    const pattern = customPattern || detectPattern(corpus);
    const sku =
      rawSku && !/^ETSY-\d+$/i.test(rawSku)
        ? rawSku
        : generateSafinaSku(technique, sizes[0] || "STD", pattern, 100 + i, corpus);

    let handle = slugify(title, i);
    if (usedHandles.has(handle)) {
      handle = `${handle}-${i}`;
    }
    usedHandles.add(handle);

    results.push({
      rowIndex: i,
      title,
      handle,
      description,
      price: priceNum,
      currency,
      quantity,
      sku,
      tags,
      rawMaterials,
      images,
      sizes,
      material,
      technique,
      shape,
      pattern,
      colors: customColors.length > 0 ? customColors : detectColors(corpus),
      rooms: detectRooms(corpus),
    });
  }

  return results;
}
