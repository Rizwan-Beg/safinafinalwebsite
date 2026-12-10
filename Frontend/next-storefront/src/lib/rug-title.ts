/**
 * Formats long Etsy/SEO rug titles into a concise luxury rug name
 * (e.g., "Hand Knotted Wool Persian Rug – Green Floral Medallion Oriental Area Carpet"
 *  -> luxuryTitle: "Green Floral Medallion", subtitle: full title).
 */
export function formatLuxuryRugTitle(rawTitle = "", metadata: Record<string, unknown> = {}) {
  if (metadata?.display_name && typeof metadata.display_name === "string") {
    const custom = metadata.display_name.trim();
    return {
      luxuryTitle: custom,
      subtitle: rawTitle.trim() !== custom ? rawTitle.trim() : "",
    };
  }

  const cleaned = (rawTitle || "Safina Heritage Rug").trim();
  const segments = cleaned.split(/\s*[–—|:]\s*/).filter(Boolean);

  // Prefer the descriptive heritage segment if present, otherwise use the main title
  let candidate = segments.length > 1 ? segments[1] : segments[0];

  candidate = candidate
    .replace(/\([^)]*\)/g, "") // remove parenthetical dimensions like (2.5x4 ft)
    .replace(/\b\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:ft|feet)?\b/gi, "")
    .replace(/\b(Home Decor|Living Room Rug|Floor Mat|Area Carpet|Area Rug|Vintage Style|Entryway Carpet)\b/gi, "")
    .replace(/[,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!candidate || candidate.split(" ").length < 2) {
    candidate = (segments[0] || cleaned)
      .replace(/\([^)]*\)/g, "")
      .replace(/\b\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:ft|feet)?\b/gi, "")
      .replace(/\b(Home Decor|Living Room Rug|Floor Mat)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  const words = candidate.split(" ").filter(Boolean);
  const luxuryTitle = words.slice(0, Math.min(6, words.length)).join(" ") || cleaned;

  return {
    luxuryTitle,
    subtitle: cleaned !== luxuryTitle ? cleaned : "",
  };
}

