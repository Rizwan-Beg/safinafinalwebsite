"""
Hybrid Personalised Recommendation & Transparent Scoring Engine.

Implements:
  - Hard constraints that cannot be overridden by semantic similarity:
      excluded_colours (exact color match; e.g. excluding navy does NOT exclude all blue),
      excluded_styles, excluded_materials, verified availability (in_stock),
      2x3 ft accent-rug guard for living/dining room searches,
      and strict requested_size matching when exact variants exist.
  - Multi-variant search across all sizes/prices/stock of every product.
  - Distinction between unavailable sizes vs products without size variants.
  - Previously shown product deduplication for "Show me more" follow-ups.
  - Documented 7-factor scoring formula (weights sum to 100%).
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from app.catalog import get_catalog_with_status, semantic_similarity_scores
from app.config import SCORING_WEIGHTS
from app.vision import compute_visual_rug_similarity

_WALNUT_FRIENDLY_COLORS = {"navy", "ivory", "cream", "camel", "emerald", "gold", "slate", "taupe", "burgundy"}
_BRIGHTENING_COLORS = {"ivory", "cream", "beige", "sage", "blush", "sand", "pastel"}


def _extract_query_signals(query: str, prefs: Dict[str, Any], room_analysis: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    q = (query or "").lower()

    desired_colors = list(prefs.get("preferred_colours") or prefs.get("preferred_colors") or [])
    excluded_colors = {c.lower() for c in (prefs.get("excluded_colours") or prefs.get("disliked_colors") or [])}
    excluded_styles = {s.lower() for s in (prefs.get("excluded_styles") or [])}
    excluded_materials = {m.lower() for m in (prefs.get("excluded_materials") or [])}

    notes_blob = " ".join(
        filter(
            None,
            [
                q,
                prefs.get("flooring") or "",
                *(prefs.get("furniture_type") or prefs.get("furniture") or []),
                *(prefs.get("furniture_notes") or []),
            ],
        )
    ).lower()

    want_bigger_room = any(k in notes_blob for k in ("look bigger", "small room", "compact", "spacious", "open up"))
    want_contrast_dark = any(k in notes_blob for k in ("dark floor", "dark hardwood", "dark wood", "espresso", "ebony"))
    has_walnut = "walnut" in notes_blob
    has_beige_marble = ("beige" in notes_blob or "cream" in notes_blob) and ("marble" in notes_blob or "neutral" in notes_blob)

    if any(k in q for k in ("cooler", "cool tone", "cool color", "cool colour")):
        desired_colors.extend(["Navy", "Blue", "Emerald", "Sage", "Slate"])
    if has_walnut:
        desired_colors.extend(["Ivory", "Burgundy", "Navy", "Camel", "Gold", "Slate"])
    if has_beige_marble:
        desired_colors.extend(["Navy", "Burgundy", "Emerald", "Gold", "Ruby", "Camel"])
    if want_contrast_dark or want_bigger_room:
        desired_colors.extend(["Ivory", "Cream", "Sage"])

    if room_analysis and room_analysis.get("mode") == "room":
        for rc in room_analysis.get("recommended_colors", []):
            if rc.lower() not in excluded_colors and rc not in desired_colors:
                desired_colors.append(rc)

    cleaned_colors: List[str] = []
    for c in desired_colors:
        if c.lower() not in excluded_colors and c not in cleaned_colors:
            cleaned_colors.append(c)

    desired_styles = [s for s in (prefs.get("preferred_styles") or []) if s.lower() not in excluded_styles]
    if "traditional" in q and "modern" in q:
        for st in ("Traditional", "Transitional"):
            if st not in desired_styles and st.lower() not in excluded_styles:
                desired_styles.append(st)
    elif room_analysis and room_analysis.get("interior_style") and not desired_styles:
        if room_analysis["interior_style"].lower() not in excluded_styles:
            desired_styles.append(room_analysis["interior_style"])

    customer_size = prefs.get("requested_size") or prefs.get("preferred_size")
    is_room_dim = bool(re.search(r"room\s*(?:is|size|measures?)?\s*\d+(?:\.\d+)?\s*(?:ft|feet|')?\s*(?:by|x|×)\s*\d+", q))
    size_m = re.search(r"(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)", q)
    if size_m and not is_room_dim and not any(p in q for p in ("what size", "which size", "best size")):
        customer_size = f"{size_m.group(1)}x{size_m.group(2)} ft"

    desired_size = customer_size or (room_analysis or {}).get("recommended_size")

    max_budget = prefs.get("budget") if prefs.get("budget") is not None else prefs.get("budget_max_inr")
    budget_m = re.search(
        r"(?:under|below|max|within|upto|up to|budget(?:\s+of)?)\s*(₹|rs\.?|inr)?\s*(\d[\d,]*)(k?)(?!\s*(?:ft|feet|foot|cm|m|inch|inches|x|×)\b)",
        q,
    )
    if budget_m:
        has_currency_or_k = bool(budget_m.group(1) or budget_m.group(3))
        parsed_budget = int(budget_m.group(2).replace(",", ""))
        if budget_m.group(3) == "k":
            parsed_budget *= 1000
        if has_currency_or_k or parsed_budget >= 500:
            max_budget = parsed_budget

    premium_bias = bool(prefs.get("premium_bias")) or any(
        k in q for k in ("more premium", "luxurious", "luxury", "heirloom", "finest", "silk")
    )

    explicit_accent = any(k in q for k in ("2x3", "2×3", "1x1", "accent rug", "door mat", "doormat", "entryway", "bedside"))

    return {
        "desired_colors": cleaned_colors,
        "excluded_colors": excluded_colors,
        "excluded_styles": excluded_styles,
        "excluded_materials": excluded_materials,
        "desired_styles": desired_styles,
        "customer_size": customer_size,
        "desired_size": desired_size,
        "max_budget": max_budget,
        "premium_bias": premium_bias,
        "explicit_accent": explicit_accent,
        "want_bigger_room": want_bigger_room,
        "want_contrast_dark": want_contrast_dark,
        "has_walnut": has_walnut,
        "has_beige_marble": has_beige_marble,
        "room_type": prefs.get("room_type") or (room_analysis or {}).get("room_type"),
    }


def _is_accent_only_size(w_ft: Optional[float], l_ft: Optional[float], size_str: str) -> bool:
    if w_ft is not None and l_ft is not None:
        return min(w_ft, l_ft) <= 3.0 and max(w_ft, l_ft) <= 4.0
    low = (size_str or "").lower()
    return any(x in low for x in ("1x1", "2x3", "2x4"))


def _match_variant_for_size(product: Dict[str, Any], target_size: Optional[str]) -> tuple[str, int, bool, Optional[str], Optional[float], Optional[float]]:
    """
    Inspect ALL in-stock variants of `product` against `target_size`.
    Distinguishes unavailable requested sizes from products without size variants.
    """
    variants = [v for v in (product.get("variants_info") or []) if v.get("in_stock", True)]
    if not variants:
        return product.get("size", "Standard"), product.get("price_inr", 0), False, None, product.get("width_ft"), product.get("length_ft")

    if not target_size:
        v0 = variants[0]
        return (
            v0.get("size", product.get("size", "Standard")),
            v0.get("price_inr") or product.get("price_inr", 0),
            True,
            None,
            v0.get("width_ft"),
            v0.get("length_ft"),
        )

    norm_target = target_size.lower().replace(" ft", "").strip()
    for v in variants:
        v_size = (v.get("size") or "").lower().replace(" ft", "").strip()
        if norm_target == v_size or norm_target in v_size:
            return (
                v["size"],
                v.get("price_inr") or product.get("price_inr", 0),
                True,
                f"Exact {v['size']} verified in stock",
                v.get("width_ft"),
                v.get("length_ft"),
            )

    # Prefer largest non-accent variant as alternative if exact size unavailable
    non_accent = [v for v in variants if not _is_accent_only_size(v.get("width_ft"), v.get("length_ft"), v.get("size", ""))]
    v_pick = non_accent[0] if non_accent else variants[0]
    disp_size = v_pick.get("size", product.get("size", "Standard"))
    if not product.get("has_size_variants", True) or disp_size.lower() == "standard":
        note = "Product has no explicit size variants listed"
    else:
        note = f"Requested {target_size} unavailable — available in {disp_size}"
    return (
        disp_size,
        v_pick.get("price_inr") or product.get("price_inr", 0),
        False,
        note,
        v_pick.get("width_ft"),
        v_pick.get("length_ft"),
    )


def _score_color(product: Dict[str, Any], sig: Dict[str, Any], rug_analysis: Optional[Dict[str, Any]]) -> tuple[float, str]:
    p_colors = {c.lower() for c in product.get("colors", [])}
    if product.get("colors_uncertain"):
        return 0.50, "Colour unverified in catalogue metadata"

    if rug_analysis and rug_analysis.get("mode") == "rug":
        vsim = compute_visual_rug_similarity(rug_analysis, product)
        return vsim, f"Visual palette match ({int(vsim * 100)}%)"

    desired = {c.lower() for c in sig["desired_colors"]}
    if not desired:
        return 0.72, f"Palette: {', '.join(product.get('colors', [])[:3]) or 'Multi-tone'}"

    matches = p_colors & desired
    if matches:
        ratio = min(1.0, 0.65 + 0.35 * (len(matches) / max(1, min(len(desired), 2))))
        return ratio, f"Matches {', '.join(m.title() for m in sorted(matches))}"

    if sig["want_contrast_dark"] and (p_colors & _BRIGHTENING_COLORS):
        return 0.92, "Light tones contrast against dark flooring"
    if sig["has_walnut"] and (p_colors & _WALNUT_FRIENDLY_COLORS):
        return 0.88, "Palette complements walnut furniture"
    return 0.35, f"Palette: {', '.join(product.get('colors', [])[:3]) or 'Heritage tones'}"


def _score_style(product: Dict[str, Any], sig: Dict[str, Any], query: str) -> tuple[float, str]:
    p_style = product.get("style", "").lower()
    desired = [s.lower() for s in sig["desired_styles"]]
    q = query.lower()

    if "traditional" in q and "modern" in q:
        if p_style in {"traditional", "transitional"}:
            p_colors = {c.lower() for c in product.get("colors", [])}
            if p_colors & {"navy", "blue", "ivory", "sage", "slate"}:
                return 0.96, f"{product['style']} design with modern-friendly tones"
            return 0.80, f"{product['style']} design"

    if not desired:
        return 0.75, f"{product.get('style', 'Heritage')} style"

    if p_style in desired:
        return 1.0, f"Matches {product['style']} style"
    if "transitional" in p_style and ("traditional" in desired or "modern" in desired):
        return 0.85, "Transitional bridge between classic & modern"
    return 0.40, f"{product.get('style')} style"


def _score_pattern(product: Dict[str, Any], sig: Dict[str, Any], query: str) -> tuple[float, str]:
    p_pat = product.get("pattern", "").lower()
    q = query.lower()
    if sig["want_bigger_room"]:
        if any(k in p_pat for k in ("minimal", "diamond", "subtle", "transitional")):
            return 0.96, "Open pattern density visually expands space"
        return 0.55, "Structured motif"

    for kw in ("medallion", "floral", "geometric", "diamond", "tribal", "minimal"):
        if kw in q and kw in p_pat:
            return 1.0, f"{kw.title()} pattern"
    return 0.72, f"{product.get('pattern')} motif"


def _score_size(disp_size: str, w: Optional[float], length: Optional[float], is_exact_size: bool, sig: Dict[str, Any]) -> tuple[float, str]:
    desired = sig.get("desired_size")
    if desired and is_exact_size:
        return 1.0, f"Exact {disp_size} match"

    if desired and w and length:
        m = re.match(r"(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)", desired.lower().replace(" ft", "").strip())
        if m:
            dw, dl = float(m.group(1)), float(m.group(2))
            area_diff = abs((w * length) - (dw * dl)) / max(1.0, dw * dl)
            score = max(0.25, 0.85 - area_diff)
            return round(score, 3), f"Available in {disp_size}"

    room = (sig.get("room_type") or "").lower()
    if "living" in room or "dining" in room:
        if w and w >= 6:
            return 0.90, f"Well-proportioned ({disp_size}) for {sig['room_type']}"
        if _is_accent_only_size(w, length, disp_size):
            return 0.10, f"Accent size ({disp_size}) — not a main living-room rug"
        return 0.55, f"Compact {disp_size}"
    if sig["want_bigger_room"] and w and 5 <= w <= 8:
        return 0.90, f"{disp_size} proportion"
    return 0.75, f"{disp_size} size"


def _score_material(product: Dict[str, Any], sig: Dict[str, Any], prefs: Dict[str, Any], query: str) -> tuple[float, str]:
    mat = product.get("material", "").lower()
    tech = product.get("technique", "").lower()
    desired_mats = [m.lower() for m in (prefs.get("preferred_materials") or [])]
    q = query.lower()

    if sig["premium_bias"]:
        if "silk" in mat and "hand-knotted" in tech:
            return 1.0, f"{product['technique']} {product['material']}"
        if "hand-knotted" in tech:
            return 0.85, f"{product['technique']} {product['material']}"
        return 0.45, f"{product['technique']} {product['material']}"

    if "wool" in q or "wool" in desired_mats:
        if "wool" in mat:
            return (0.95 if "hand-knotted" in tech else 0.85), product["material"]
        return 0.40, product["material"]
    if "silk" in q or "silk" in desired_mats:
        return (1.0 if "silk" in mat else 0.45), product["material"]

    return (0.85 if "hand-knotted" in tech else 0.72), f"{product['technique']} {product['material']}"


def _score_budget(price_inr: int, sig: Dict[str, Any]) -> tuple[float, str]:
    max_b = sig.get("max_budget")
    if price_inr <= 0:
        return 0.5, "Price on request"
    if max_b:
        if price_inr <= max_b:
            return 1.0, f"Within ₹{max_b:,} budget (₹{price_inr:,})"
        over_ratio = (price_inr - max_b) / max(1, max_b)
        return max(0.0, 0.3 - over_ratio), f"Above ₹{max_b:,} budget"
    if sig["premium_bias"]:
        return (0.95 if price_inr >= 60000 else 0.65), f"₹{price_inr:,}"
    return 0.80, f"₹{price_inr:,}"


def _run_scoring_pass(
    products: List[Dict[str, Any]],
    sem_scores: List[float],
    sig: Dict[str, Any],
    prefs: Dict[str, Any],
    query: str,
    rejected_set: set[str],
    already_shown_set: set[str],
    rug_img_analysis: Optional[Dict[str, Any]],
    w_cfg: Dict[str, float],
    require_exact_size: bool = False,
    strict_budget: bool = True,
    allow_accent_in_living: bool = False,
    fallback_note: Optional[str] = None,
) -> List[Dict[str, Any]]:
    is_living_room = (sig.get("room_type") or "").lower() in {"living room", "dining room"}
    scored: List[Dict[str, Any]] = []

    for idx, p in enumerate(products):
        if not p.get("in_stock", True):
            continue
        if p["id"] in rejected_set or p["id"] in already_shown_set:
            continue

        # Hard Constraint 1: Excluded colours (exact color check; 'navy' never excludes 'blue')
        p_colors_low = {c.lower() for c in p.get("colors", [])}
        if sig["excluded_colors"]:
            if p_colors_low & sig["excluded_colors"]:
                continue
            # If product color couldn't be verified at all when user actively excluded a color, skip unsafe guess
            if p.get("colors_uncertain"):
                continue

        # Hard Constraint 2: Excluded styles & materials
        if sig["excluded_styles"] and p.get("style", "").lower() in sig["excluded_styles"]:
            continue
        if sig["excluded_materials"]:
            p_mat_low = p.get("material", "").lower()
            if any(em in p_mat_low for em in sig["excluded_materials"]):
                continue

        disp_size, disp_price, is_exact_size, size_note, v_w, v_l = _match_variant_for_size(
            p, sig.get("customer_size") or sig.get("desired_size")
        )

        # Hard Constraint 3: Living-room 2x3 ft accent-rug guard
        if is_living_room and not sig["explicit_accent"] and not allow_accent_in_living:
            if _is_accent_only_size(v_w, v_l, disp_size):
                continue

        # Hard Constraint 4: Exact customer size when required
        if require_exact_size and sig.get("customer_size") and not is_exact_size:
            continue

        if strict_budget and sig["max_budget"] and disp_price > 0 and disp_price > sig["max_budget"]:
            continue

        c_score, c_reason = _score_color(p, sig, rug_img_analysis)
        s_score, s_reason = _score_style(p, sig, query)
        pat_score, pat_reason = _score_pattern(p, sig, query)
        sz_score, sz_reason = _score_size(disp_size, v_w, v_l, is_exact_size, sig)
        m_score, m_reason = _score_material(p, sig, prefs, query)
        b_score, b_reason = _score_budget(disp_price, sig)

        sem = sem_scores[idx] if idx < len(sem_scores) else 0.5
        if rug_img_analysis:
            pref_score = 0.65 * compute_visual_rug_similarity(rug_img_analysis, p) + 0.35 * sem
        else:
            pref_score = sem

        total = (
            w_cfg["color"] * c_score
            + w_cfg["style"] * s_score
            + w_cfg["pattern"] * pat_score
            + w_cfg["size"] * sz_score
            + w_cfg["material"] * m_score
            + w_cfg["budget"] * b_score
            + w_cfg["preference"] * pref_score
        )
        match_pct = int(round(max(0.0, min(1.0, total)) * 100))

        reasons = [r for r, sc in [(c_reason, c_score), (s_reason, s_score), (sz_reason, sz_score), (m_reason, m_score)] if sc >= 0.72]
        if not reasons:
            reasons = [c_reason, s_reason, m_reason]

        accent_warning = (
            "Accent rug size — not sized as a main living-room rug"
            if (is_living_room and _is_accent_only_size(v_w, v_l, disp_size))
            else None
        )

        scored.append(
            {
                "id": p["id"],
                "handle": p["handle"],
                "title": p["title"],
                "price_inr": disp_price,
                "price_display": f"₹{disp_price:,}" if disp_price > 0 else "Price on request",
                "size": disp_size,
                "available_sizes": p.get("available_sizes", [disp_size]),
                "has_size_variants": p.get("has_size_variants", True),
                "is_size_alternative": bool(sig.get("customer_size") and not is_exact_size),
                "size_match_note": accent_warning or (size_note if sig.get("customer_size") else None),
                "material": p["material"],
                "material_verified": p.get("material_verified", True),
                "technique": p["technique"],
                "style": p["style"],
                "pattern": p["pattern"],
                "colors": p["colors"],
                "colors_uncertain": p.get("colors_uncertain", False),
                "in_stock": p["in_stock"],
                "inventory_quantity": p["inventory_quantity"],
                "thumbnail": p["thumbnail"],
                "url": p["url"],
                "match_score": match_pct,
                "score_breakdown": {
                    "color": round(c_score * 100),
                    "style": round(s_score * 100),
                    "pattern": round(pat_score * 100),
                    "size": round(sz_score * 100),
                    "material": round(m_score * 100),
                    "budget": round(b_score * 100),
                    "preference": round(pref_score * 100),
                },
                "why_it_fits": "; ".join(reasons[:3]),
                "fallback_note": fallback_note,
                "description": p["description"],
                "_sort_key": (
                    1 if (sig.get("customer_size") and is_exact_size) else 0,
                    round(total, 4),
                    disp_price if sig["premium_bias"] else 0,
                ),
            }
        )

    scored.sort(key=lambda item: item["_sort_key"], reverse=True)
    for item in scored:
        item.pop("_sort_key", None)
    return scored


def recommend_rugs(
    query: str,
    preferences: Dict[str, Any],
    room_analysis: Optional[Dict[str, Any]] = None,
    rejected_ids: Optional[List[str]] = None,
    previously_shown_ids: Optional[List[str]] = None,
    show_more: bool = False,
    top_k: int = 4,
    weights: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """
    Retrieve, filter, score, and rank real Medusa catalog rugs.
    Strictly enforces excluded_colours/styles/materials and requested_size when in stock.
    """
    w_cfg = weights or SCORING_WEIGHTS
    products, embeddings, status = get_catalog_with_status()
    if status == "unavailable":
        return {"recommendations": [], "catalog_status": "service_unavailable", "signals": {}}
    if not products:
        return {"recommendations": [], "catalog_status": "empty", "signals": {}}

    rejected_set = set(rejected_ids or [])
    shown_exclude_set = set(previously_shown_ids or []) if show_more else set()
    sig = _extract_query_signals(query, preferences, room_analysis)
    rug_img_analysis = room_analysis if (room_analysis and room_analysis.get("mode") == "rug") else None

    sem_query = " ".join(
        filter(
            None,
            [
                query,
                " ".join(sig["desired_colors"]),
                " ".join(sig["desired_styles"]),
                sig.get("room_type") or "",
                (room_analysis or {}).get("furniture_notes") or "",
            ],
        )
    )
    sem_scores = semantic_similarity_scores(sem_query, embeddings)

    catalog_status = "ok"
    scored: List[Dict[str, Any]] = []

    # Pass 1: Strict customer size (if specified) + strict budget + hard exclusions
    if sig.get("customer_size"):
        scored = _run_scoring_pass(
            products, sem_scores, sig, preferences, query, rejected_set, shown_exclude_set,
            rug_img_analysis, w_cfg, require_exact_size=True, strict_budget=True,
        )

    # Pass 2: Any non-accent size + strict budget + hard exclusions
    if not scored:
        fallback_msg = (
            f"No exact {sig['customer_size']} match in stock — showing closest available sizes"
            if sig.get("customer_size")
            else None
        )
        scored = _run_scoring_pass(
            products, sem_scores, sig, preferences, query, rejected_set, shown_exclude_set,
            rug_img_analysis, w_cfg, require_exact_size=False, strict_budget=True,
            fallback_note=fallback_msg,
        )
        if scored and fallback_msg:
            catalog_status = "fallback_relaxed"

    # Pass 3: Relax budget while STILL enforcing hard excluded_colours / excluded_styles / excluded_materials
    if not scored and sig.get("max_budget"):
        catalog_status = "fallback_relaxed"
        scored = _run_scoring_pass(
            products, sem_scores, sig, preferences, query, rejected_set, shown_exclude_set,
            rug_img_analysis, w_cfg, require_exact_size=False, strict_budget=False,
            fallback_note=f"No unseen piece under ₹{sig['max_budget']:,} — showing closest alternatives",
        )

    # If user explicitly asked for "Show me more" and no unseen matching products exist, report cleanly!
    if show_more and not scored:
        return {
            "recommendations": [],
            "total_candidates": 0,
            "catalog_status": "no_new_options",
            "no_new_options": True,
            "already_shown_count": len(shown_exclude_set),
            "signals": {
                "desired_colors": sig["desired_colors"],
                "excluded_colors": sorted(sig["excluded_colors"]),
                "desired_styles": sig["desired_styles"],
                "customer_size": sig["customer_size"],
                "max_budget": sig["max_budget"],
            },
            "scoring_methodology": w_cfg,
        }

    return {
        "recommendations": scored[:top_k],
        "total_candidates": len(scored),
        "catalog_status": catalog_status if scored else "empty",
        "no_new_options": False,
        "signals": {
            "desired_colors": sig["desired_colors"],
            "excluded_colors": sorted(sig["excluded_colors"]),
            "desired_styles": sig["desired_styles"],
            "customer_size": sig["customer_size"],
            "desired_size": sig["desired_size"],
            "max_budget": sig["max_budget"],
            "premium_bias": sig["premium_bias"],
        },
        "scoring_methodology": w_cfg,
    }
