"""
Live Medusa Catalog Client & Semantic Indexer for Safina Carpets.

Fetches real published products, metadata attributes, all variants/sizes,
prices, and stock counts from MedusaJS (/store/products), filters out any
non-rug starter demo items, and exposes real inventory profiles + status.
"""

from __future__ import annotations

import math
import re
import threading
import time
from typing import Any, Dict, List, Optional

import numpy as np
import requests

from app.config import (
    CATALOG_CACHE_TTL_SECONDS,
    MEDUSA_BACKEND_URL,
    MEDUSA_PUBLISHABLE_KEY,
)
from app.vector import get_embedder

_LOCK = threading.Lock()
_CACHE_PRODUCTS: List[Dict[str, Any]] = []
_CACHE_EMBEDDINGS: Optional[np.ndarray] = None
_CACHE_TS: float = 0.0
_CACHE_STATUS: str = "uninitialized"  # ok | unavailable | override
_CACHE_ERROR: str = ""
_REGION_ID_CACHE: str = ""
_RUNTIME_PUB_KEY: str = ""
_RUNTIME_MEDUSA_URL: str = ""
_RUNTIME_SNAPSHOT_HASH: str = ""
_CATALOG_OVERRIDE: Optional[List[Dict[str, Any]]] = None
_FORCE_SERVICE_ERROR: bool = False

_DEMO_APPAREL_HANDLES = {"t-shirt", "sweatshirt", "sweatpants", "shorts"}


def set_catalog_override(items: Optional[List[Dict[str, Any]]]) -> None:
    """Inject an explicit catalog snapshot (used by benchmark/unit tests)."""
    global _CATALOG_OVERRIDE, _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, _CACHE_TS, _CACHE_STATUS, _FORCE_SERVICE_ERROR
    with _LOCK:
        _FORCE_SERVICE_ERROR = False
        _CATALOG_OVERRIDE = [normalize_rug_record(item) for item in items] if items is not None else None
        _CACHE_PRODUCTS = []
        _CACHE_EMBEDDINGS = None
        _CACHE_TS = 0.0
        _CACHE_STATUS = "override" if items is not None else "uninitialized"


def set_catalog_service_unavailable(flag: bool) -> None:
    """Simulate Medusa catalog unavailability for failure-handling tests."""
    global _FORCE_SERVICE_ERROR, _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, _CACHE_TS
    with _LOCK:
        _FORCE_SERVICE_ERROR = flag
        if flag:
            _CACHE_PRODUCTS = []
            _CACHE_EMBEDDINGS = None
            _CACHE_TS = 0.0


def _is_allowed_medusa_url(url: str) -> bool:
    """Allow only configured MEDUSA_BACKEND_URL or local/docker-internal Medusa hosts (prevents SSRF)."""
    from urllib.parse import urlparse
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    allowed_hosts = {"127.0.0.1", "localhost", "medusa"}
    if MEDUSA_BACKEND_URL:
        cfg_host = urlparse(MEDUSA_BACKEND_URL).hostname
        if cfg_host:
            allowed_hosts.add(cfg_host.lower())
    return parsed.hostname.lower() in allowed_hosts


def configure_runtime_medusa(publishable_key: Optional[str] = None, medusa_url: Optional[str] = None) -> None:
    """Accept dynamic publishable key / allowlisted URL forwarded from authenticated Medusa /store/chat."""
    global _RUNTIME_PUB_KEY, _RUNTIME_MEDUSA_URL, _CACHE_TS
    changed = False
    with _LOCK:
        if publishable_key and publishable_key.strip() and publishable_key.strip() != _RUNTIME_PUB_KEY:
            _RUNTIME_PUB_KEY = publishable_key.strip()
            changed = True
        if medusa_url and medusa_url.strip():
            cleaned_url = medusa_url.strip().rstrip("/")
            if _is_allowed_medusa_url(cleaned_url) and cleaned_url != _RUNTIME_MEDUSA_URL:
                _RUNTIME_MEDUSA_URL = cleaned_url
                changed = True
        if changed and _CACHE_STATUS != "ok":
            _CACHE_TS = 0.0


def set_runtime_catalog_snapshot(raw_products: Optional[List[Dict[str, Any]]]) -> None:
    """Ingest live published catalog products pushed directly by Medusa /store/chat."""
    global _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, _CACHE_TS, _CACHE_STATUS, _CACHE_ERROR, _RUNTIME_SNAPSHOT_HASH
    if not raw_products:
        return
    rugs: List[Dict[str, Any]] = []
    for item in raw_products:
        handle = str(item.get("handle") or "").lower()
        title = str(item.get("title") or "").lower()
        if handle in _DEMO_APPAREL_HANDLES or title.startswith("medusa ") or title == "sdfsdf":
            continue
        rugs.append(normalize_rug_record(item))

    sig = "|".join(f"{r['id']}:{r['price_inr']}:{r['size']}" for r in rugs)
    with _LOCK:
        if _CATALOG_OVERRIDE is not None or _FORCE_SERVICE_ERROR:
            return
        if sig == _RUNTIME_SNAPSHOT_HASH and _CACHE_PRODUCTS:
            _CACHE_TS = time.time()
            _CACHE_STATUS = "ok"
            return
        _CACHE_PRODUCTS = rugs
        _CACHE_EMBEDDINGS = _compute_embeddings(rugs)
        _CACHE_TS = time.time()
        _CACHE_STATUS = "ok"
        _CACHE_ERROR = ""
        _RUNTIME_SNAPSHOT_HASH = sig


def _parse_dimensions_ft(text: str) -> tuple[Optional[float], Optional[float]]:
    if not text:
        return None, None
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:'|ft|feet)?\s*[xX×*]\s*(\d+(?:\.\d+)?)", str(text))
    if not m:
        return None, None
    w, length = float(m.group(1)), float(m.group(2))
    if w > 30 or length > 30:
        w = round(w / 30.48, 1)
        length = round(length / 30.48, 1)
    return w, length


def _format_size_label(w: float, length: float) -> str:
    ws = str(int(w)) if float(w).is_integer() else str(w)
    ls = str(int(length)) if float(length).is_integer() else str(length)
    return f"{ws}x{ls} ft"


def _normalize_str_list(val: Any) -> List[str]:
    if isinstance(val, list):
        return [str(v).strip() for v in val if str(v).strip()]
    if isinstance(val, str):
        return [s.strip() for s in re.split(r"[,/|]+", val) if s.strip()]
    return []


def _extract_variant_price_inr(variant: Dict[str, Any]) -> int:
    base = 0.0
    calc = variant.get("calculated_price")
    if isinstance(calc, dict):
        base = float(calc.get("calculated_amount") or 0)
    elif isinstance(calc, (int, float)):
        base = float(calc)
    else:
        prices = variant.get("prices") or (variant.get("price_set") or {}).get("prices") or []
        if prices:
            inr = next((p for p in prices if str(p.get("currency_code") or "").lower() == "inr"), None)
            pick = inr or prices[0]
            base = float((pick or {}).get("amount") or 0)
    return int(round(base * 1.05)) if base > 0 else 0


def _extract_variants_info(raw: Dict[str, Any]) -> tuple[List[Dict[str, Any]], int, bool, Optional[int]]:
    raw_variants = raw.get("variants") or []
    meta = raw.get("metadata") or {}
    fallback_size = str(raw.get("size") or meta.get("size") or "").strip()

    # Handle explicit pre-normalized test records
    if not raw_variants:
        price_inr = 0
        if isinstance(raw.get("price_inr"), (int, float)) and raw["price_inr"] > 0:
            price_inr = int(round(raw["price_inr"]))
        elif isinstance(raw.get("price"), (int, float)) and raw["price"] > 0:
            price_inr = int(round(raw["price"]))
        in_stock = bool(raw.get("in_stock", True))
        qty = raw.get("inventory_quantity")
        inv_qty = int(qty) if isinstance(qty, (int, float)) else None
        w, length = _parse_dimensions_ft(fallback_size or f"{raw.get('title', '')} {raw.get('description', '')}")
        size_label = _format_size_label(w, length) if (w and length) else (fallback_size or "Standard")
        return (
            [
                {
                    "id": f"{raw.get('id', 'v')}_0",
                    "size": size_label,
                    "width_ft": w,
                    "length_ft": length,
                    "price_inr": price_inr,
                    "in_stock": in_stock,
                    "inventory_quantity": inv_qty,
                }
            ],
            price_inr,
            in_stock,
            inv_qty,
        )

    parsed_variants: List[Dict[str, Any]] = []
    any_available = False
    total_qty = 0
    has_tracked = False
    default_price = 0

    for idx, v in enumerate(raw_variants):
        v_title = str(v.get("title") or "").strip()
        size_source = v_title if (v_title and v_title.lower() != "default variant") else fallback_size
        w, length = _parse_dimensions_ft(size_source or f"{raw.get('title', '')}")
        size_label = _format_size_label(w, length) if (w and length) else (size_source or "Standard")

        v_price = _extract_variant_price_inr(v)
        if v_price == 0 and isinstance(raw.get("price_inr"), (int, float)) and raw["price_inr"] > 0:
            v_price = int(round(raw["price_inr"]))
        if default_price == 0 and v_price > 0:
            default_price = v_price

        manage = bool(v.get("manage_inventory"))
        qty = v.get("inventory_quantity")
        if manage and isinstance(qty, (int, float)):
            has_tracked = True
            v_qty = max(0, int(qty))
            total_qty += v_qty
            v_in_stock = v_qty > 0
        else:
            v_qty = None
            v_in_stock = True

        if v_in_stock:
            any_available = True

        parsed_variants.append(
            {
                "id": str(v.get("id") or f"{raw.get('id', 'v')}_{idx}"),
                "size": size_label,
                "width_ft": float(w) if w else None,
                "length_ft": float(length) if length else None,
                "price_inr": v_price,
                "in_stock": v_in_stock,
                "inventory_quantity": v_qty,
            }
        )

    return parsed_variants, default_price, any_available, (total_qty if has_tracked else None)


def _infer_style(title: str, desc: str, meta: Dict[str, Any]) -> str:
    explicit = meta.get("style") or meta.get("category")
    if explicit:
        return str(explicit)
    blob = f"{title} {desc} {meta.get('pattern', '')}".lower()
    if any(k in blob for k in ("transitional", "pastel", "ottoman")):
        return "Transitional"
    if any(k in blob for k in ("modern", "mid-century", "midcentury", "abstract", "minimal", "berber", "moroccan")):
        return "Modern"
    if any(k in blob for k in ("tribal", "kilim", "afghan")):
        return "Tribal"
    return "Traditional"


def normalize_rug_record(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize either a Medusa API product or an already-normalized dict."""
    meta = raw.get("metadata") or {}
    title = str(raw.get("title") or raw.get("name") or "Safina Heritage Rug").strip()
    handle = str(raw.get("handle") or raw.get("id") or "").strip()
    desc = str(raw.get("description") or "").strip()

    colors = _normalize_str_list(raw.get("colors") or meta.get("colors") or meta.get("color"))
    colors_uncertain = False
    if not colors:
        color_vocab = [
            "navy", "blue", "sapphire", "teal", "emerald", "green", "sage", "olive",
            "ivory", "cream", "beige", "gold", "mustard", "ochre", "burgundy", "maroon",
            "wine", "ruby", "crimson", "red", "terracotta", "rust", "charcoal",
            "slate", "grey", "gray", "camel", "taupe", "blush", "sand", "black", "brown",
        ]
        low = f"{title} {desc}".lower()
        colors = [c.title() for c in color_vocab if re.search(rf"\b{re.escape(c)}\b", low)]
        if not colors:
            colors_uncertain = True

    rooms = _normalize_str_list(raw.get("rooms") or meta.get("rooms"))
    material = str(raw.get("material") or meta.get("material") or "").strip()
    material_verified = bool(raw.get("material") or meta.get("material"))
    if not material:
        # Infer from title/description without falsely marking unverified metadata
        low_m = f"{title} {desc}".lower()
        if "wool" in low_m and "silk" in low_m:
            material = "Wool & Silk"
        elif "silk" in low_m:
            material = "Silk"
        elif "wool" in low_m:
            material = "Wool"
        else:
            material = "Handcrafted Textile"

    technique = str(raw.get("technique") or meta.get("technique") or "Hand-Knotted").strip()
    shape = str(raw.get("shape") or meta.get("shape") or "Rectangle").strip()
    pattern = str(raw.get("pattern") or meta.get("pattern") or "Traditional").strip()
    style = str(raw.get("style") or _infer_style(title, desc, meta)).strip()

    variants_info, default_price, in_stock, inv_qty = _extract_variants_info(raw)
    available_sizes = []
    for v in variants_info:
        if v["in_stock"] and v["size"] not in available_sizes:
            available_sizes.append(v["size"])
    if not available_sizes and variants_info:
        available_sizes = [variants_info[0]["size"]]

    has_size_variants = any(
        v.get("width_ft") is not None and v.get("length_ft") is not None
        for v in variants_info
    )

    primary_variant = next((v for v in variants_info if v["in_stock"]), variants_info[0] if variants_info else {})
    size_str = str(raw.get("size") or primary_variant.get("size") or "Standard")
    width_ft = raw.get("width_ft") or primary_variant.get("width_ft")
    length_ft = raw.get("length_ft") or primary_variant.get("length_ft")

    thumbnail = raw.get("thumbnail") or ""
    if not thumbnail and isinstance(raw.get("images"), list) and raw["images"]:
        first_img = raw["images"][0]
        thumbnail = first_img.get("url", "") if isinstance(first_img, dict) else str(first_img)

    if colors_uncertain and thumbnail:
        try:
            from app.vision import extract_colors_from_thumbnail_path
            img_colors = extract_colors_from_thumbnail_path(thumbnail)
            if img_colors:
                colors = img_colors
                colors_uncertain = False
        except Exception:
            pass

    pid = str(raw.get("id") or handle)
    search_text = " | ".join(
        filter(
            None,
            [
                title,
                desc,
                f"Style: {style}",
                f"Pattern: {pattern}",
                f"Material: {material}",
                f"Technique: {technique}",
                f"Colors: {', '.join(colors)}",
                f"Rooms: {', '.join(rooms)}",
                f"Sizes: {', '.join(available_sizes)}",
            ],
        )
    )

    return {
        "id": pid,
        "handle": handle,
        "title": title,
        "description": desc,
        "material": material,
        "material_verified": material_verified,
        "technique": technique,
        "shape": shape,
        "pattern": pattern,
        "style": style,
        "colors": colors,
        "colors_uncertain": colors_uncertain,
        "rooms": rooms,
        "size": size_str,
        "available_sizes": available_sizes,
        "has_size_variants": has_size_variants,
        "variants_info": variants_info,
        "width_ft": float(width_ft) if width_ft else None,
        "length_ft": float(length_ft) if length_ft else None,
        "price_inr": default_price,
        "in_stock": in_stock,
        "inventory_quantity": inv_qty,
        "thumbnail": thumbnail,
        "url": f"/purchase/{pid}",
        "search_text": search_text,
    }


def _fetch_live_medusa_products() -> List[Dict[str, Any]]:
    global _REGION_ID_CACHE
    pub_key = _RUNTIME_PUB_KEY or MEDUSA_PUBLISHABLE_KEY
    candidate_bases = []
    for base in (_RUNTIME_MEDUSA_URL, MEDUSA_BACKEND_URL, "http://127.0.0.1:9000"):
        if base and base not in candidate_bases:
            candidate_bases.append(base)

    headers: Dict[str, str] = {}
    if pub_key:
        headers["x-publishable-api-key"] = pub_key

    last_exc: Optional[Exception] = None
    for base_url in candidate_bases:
        try:
            if not _REGION_ID_CACHE:
                try:
                    r_res = requests.get(f"{base_url}/store/regions", headers=headers, timeout=12)
                    if r_res.ok:
                        regions = r_res.json().get("regions") or []
                        if regions:
                            _REGION_ID_CACHE = regions[0].get("id", "")
                except Exception:
                    pass

            params: Dict[str, Any] = {
                "limit": 200,
                "fields": "*variants.calculated_price,*variants.prices,+variants.inventory_quantity,+variants.manage_inventory,+metadata",
            }
            if _REGION_ID_CACHE:
                params["region_id"] = _REGION_ID_CACHE

            res = requests.get(f"{base_url}/store/products", headers=headers, params=params, timeout=25)
            res.raise_for_status()
            raw_products = res.json().get("products") or []

            rugs: List[Dict[str, Any]] = []
            for item in raw_products:
                handle = str(item.get("handle") or "").lower()
                title = str(item.get("title") or "").lower()
                if handle in _DEMO_APPAREL_HANDLES or title.startswith("medusa ") or title == "sdfsdf":
                    continue
                rugs.append(normalize_rug_record(item))
            return rugs
        except Exception as exc:
            last_exc = exc

    if last_exc:
        raise last_exc
    return []


def _compute_embeddings(products: List[Dict[str, Any]]) -> Optional[np.ndarray]:
    if not products:
        return None
    embedder = get_embedder()
    texts = [p["search_text"] for p in products]
    vecs = np.asarray(embedder.embed_documents(texts), dtype=np.float32)
    norms = np.linalg.norm(vecs, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return vecs / norms


def get_catalog_with_status(force_refresh: bool = False) -> tuple[List[Dict[str, Any]], Optional[np.ndarray], str]:
    """Return (products, normalized_embeddings, status) where status is ok | override | unavailable."""
    global _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, _CACHE_TS, _CACHE_STATUS, _CACHE_ERROR
    with _LOCK:
        if _FORCE_SERVICE_ERROR:
            return [], None, "unavailable"

        if _CATALOG_OVERRIDE is not None:
            if not _CACHE_PRODUCTS:
                _CACHE_PRODUCTS = list(_CATALOG_OVERRIDE)
                _CACHE_EMBEDDINGS = _compute_embeddings(_CACHE_PRODUCTS)
            _CACHE_STATUS = "override"
            return _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, "ok"

        now = time.time()
        if not force_refresh and _CACHE_PRODUCTS and (now - _CACHE_TS) < CATALOG_CACHE_TTL_SECONDS:
            return _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, "ok"

    # Perform slow network I/O and embedding computation outside _LOCK
    try:
        products = _fetch_live_medusa_products()
        embeddings = _compute_embeddings(products)
        with _LOCK:
            if _FORCE_SERVICE_ERROR:
                return [], None, "unavailable"
            if _CATALOG_OVERRIDE is not None:
                return _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, "ok"
            _CACHE_PRODUCTS = products
            _CACHE_EMBEDDINGS = embeddings
            _CACHE_TS = time.time()
            _CACHE_STATUS = "ok"
            _CACHE_ERROR = ""
            return _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, "ok"
    except Exception as exc:
        with _LOCK:
            _CACHE_ERROR = str(exc)
            print(f"[Chatbot Catalog] Live Medusa fetch failed: {exc}")
            if _CACHE_PRODUCTS:
                return _CACHE_PRODUCTS, _CACHE_EMBEDDINGS, "ok"
            _CACHE_STATUS = "unavailable"
            return [], None, "unavailable"


def get_catalog(force_refresh: bool = False) -> tuple[List[Dict[str, Any]], Optional[np.ndarray]]:
    products, embeddings, _ = get_catalog_with_status(force_refresh=force_refresh)
    return products, embeddings


def get_inventory_profile() -> Dict[str, Any]:
    """Summarize actual in-stock colors, sizes, styles, materials, and price bounds."""
    products, _, status = get_catalog_with_status()
    in_stock = [p for p in products if p.get("in_stock", True)]
    colors = sorted({c for p in in_stock for c in p.get("colors", [])})
    sizes = sorted({s for p in in_stock for s in p.get("available_sizes", [p.get("size", "")]) if s})
    styles = sorted({p.get("style", "") for p in in_stock if p.get("style")})
    materials = sorted({p.get("material", "") for p in in_stock if p.get("material")})
    prices = [p["price_inr"] for p in in_stock if p.get("price_inr", 0) > 0]
    return {
        "status": status,
        "in_stock_count": len(in_stock),
        "colors": colors,
        "sizes": sizes,
        "styles": styles,
        "materials": materials,
        "min_price_inr": min(prices) if prices else 0,
        "max_price_inr": max(prices) if prices else 0,
    }


def get_product_by_id(product_id: str) -> Optional[Dict[str, Any]]:
    if not product_id:
        return None
    products, _ = get_catalog()
    for p in products:
        if p["id"] == product_id or p["handle"] == product_id:
            return p
    return None


def semantic_similarity_scores(query: str, embeddings: Optional[np.ndarray]) -> List[float]:
    if not query or embeddings is None or len(embeddings) == 0:
        return []
    embedder = get_embedder()
    q_vec = np.asarray(embedder.embed_query(query), dtype=np.float32)
    q_norm = np.linalg.norm(q_vec)
    if q_norm == 0:
        return [0.0] * len(embeddings)
    q_vec = q_vec / q_norm
    sims = embeddings @ q_vec
    return [max(0.0, min(1.0, (float(s) + 1.0) / 2.0 if math.isfinite(float(s)) else 0.0)) for s in sims]
