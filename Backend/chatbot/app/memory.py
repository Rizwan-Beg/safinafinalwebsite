"""
Structured Conversation State & Persistent Negative Preferences for Safina Carpets.

Maintains:
  preferred_colours, excluded_colours, preferred_styles, excluded_styles,
  preferred_materials, excluded_materials, requested_size, budget,
  furniture_type, room_analysis, previously_shown_product_ids
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.catalog import get_inventory_profile, get_product_by_id
from app.config import CHROMA_DIR, SESSION_TTL_SECONDS

_LOCK = threading.Lock()

_COLOR_TERMS = [
    "navy", "blue", "sapphire", "teal", "emerald", "green", "sage", "olive",
    "ivory", "cream", "beige", "gold", "mustard", "ochre", "burgundy", "maroon",
    "wine", "ruby", "crimson", "red", "terracotta", "rust", "charcoal",
    "slate", "grey", "gray", "camel", "taupe", "blush", "sand", "black", "brown",
]

_STYLE_TERMS = ["traditional", "modern", "transitional", "tribal", "berber", "persian", "oriental", "mid-century"]
_MATERIAL_TERMS = ["wool", "silk", "cotton", "jute", "viscose"]

_FLOORING_CUES = [
    "marble", "dark hardwood", "dark wood", "hardwood", "dark floor", "light floor",
    "wood floor", "wooden floor", "camel flooring", "stone floor", "tile", "terrazzo", "oak floor",
]

_FURNITURE_CUES = [
    "walnut", "beige sofa", "cream sofa", "grey sofa", "leather sofa", "sofa",
    "dining table", "coffee table", "oak", "teak", "mahogany", "bed",
]


def _default_preferences() -> Dict[str, Any]:
    return {
        "preferred_colours": [],
        "excluded_colours": [],
        "preferred_styles": [],
        "excluded_styles": [],
        "preferred_materials": [],
        "excluded_materials": [],
        "requested_size": None,
        "budget": None,
        "furniture_type": [],
        "room_type": None,
        "flooring": None,
        "room_dimensions": None,
        "furniture_notes": [],
        "premium_bias": False,
        # Aliases kept for backward compatibility
        "preferred_colors": [],
        "disliked_colors": [],
        "preferred_size": None,
        "budget_max_inr": None,
        "furniture": [],
        "interior_style": None,
    }


def _sync_preference_aliases(prefs: Dict[str, Any]) -> Dict[str, Any]:
    """Keep canonical schema keys and legacy aliases strictly synchronized."""
    prefs["preferred_colors"] = list(prefs["preferred_colours"])
    prefs["disliked_colors"] = list(prefs["excluded_colours"])
    prefs["preferred_size"] = prefs["requested_size"]
    prefs["budget_max_inr"] = prefs["budget"]
    prefs["furniture"] = list(prefs["furniture_type"])
    prefs["interior_style"] = prefs["preferred_styles"][0] if prefs["preferred_styles"] else None
    return prefs


def _default_state(session_id: str) -> Dict[str, Any]:
    now = time.time()
    return {
        "session_id": session_id,
        "created_at": now,
        "updated_at": now,
        "expires_at": now + SESSION_TTL_SECONDS,
        "memory_consent": False,
        "preferences": _default_preferences(),
        "uploaded_image_ref": None,
        "room_analysis": {},
        "selected_product_id": None,
        "rejected_product_ids": [],
        "previously_shown_product_ids": [],
        "last_recommended_ids": [],
        "latest_request": "",
        "shopping_intent": "Discover luxury rugs",
        "shopping_objective": "Discover luxury rugs",
        "asked_questions": [],
        "conversation_summary": "",
    }


class SessionMemoryStore:
    def __init__(self, db_path: Optional[str] = None):
        if db_path is None:
            base_dir = Path(CHROMA_DIR)
            try:
                base_dir.mkdir(parents=True, exist_ok=True)
                db_path = str(base_dir / "sessions.sqlite3")
            except OSError:
                db_path = str(Path(__file__).resolve().parent.parent / ".chatbot_sessions.sqlite3")
        self.db_path = db_path
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False, timeout=5.0)
        conn.execute("PRAGMA busy_timeout = 5000")
        return conn

    def _init_db(self) -> None:
        with _LOCK, self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_sessions (
                    session_id TEXT PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    expires_at REAL NOT NULL
                )
                """
            )
            conn.commit()

    def _purge_expired(self, conn: sqlite3.Connection) -> None:
        conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (time.time(),))

    def get(self, session_id: str) -> Dict[str, Any]:
        loaded: Optional[Dict[str, Any]] = None
        with _LOCK, self._connect() as conn:
            self._purge_expired(conn)
            row = conn.execute(
                "SELECT state_json, expires_at FROM chat_sessions WHERE session_id = ?",
                (session_id,),
            ).fetchone()
            if not row:
                return _default_state(session_id)
            try:
                loaded = json.loads(row[0])
            except Exception:
                return _default_state(session_id)

        try:
            base = _default_state(session_id)
            base.update(loaded)
            prefs = _default_preferences()
            loaded_prefs = loaded.get("preferences") or {}
            prefs.update(loaded_prefs)
            # Hydrate canonical fields from older stored aliases if present
            if not prefs["preferred_colours"] and loaded_prefs.get("preferred_colors"):
                prefs["preferred_colours"] = list(loaded_prefs["preferred_colors"])
            if not prefs["excluded_colours"] and loaded_prefs.get("disliked_colors"):
                prefs["excluded_colours"] = list(loaded_prefs["disliked_colors"])
            if not prefs["requested_size"] and loaded_prefs.get("preferred_size"):
                prefs["requested_size"] = loaded_prefs["preferred_size"]
            if prefs["budget"] is None and loaded_prefs.get("budget_max_inr") is not None:
                prefs["budget"] = loaded_prefs["budget_max_inr"]
            if not prefs["furniture_type"] and loaded_prefs.get("furniture"):
                prefs["furniture_type"] = list(loaded_prefs["furniture"])
            base["preferences"] = _sync_preference_aliases(prefs)

            if not base.get("previously_shown_product_ids") and base.get("last_recommended_ids"):
                base["previously_shown_product_ids"] = list(base["last_recommended_ids"])

            ra = base.get("room_analysis")
            if isinstance(ra, dict) and ra.get("mode") == "room" and "visual_observations" not in ra:
                inv_colors = get_inventory_profile().get("colors") or []
                inv_low = {c.lower(): c for c in inv_colors}
                if inv_colors:
                    grounded = [inv_low[c.lower()] for c in (ra.get("recommended_colors") or []) if c.lower() in inv_low]
                    ra["recommended_colors"] = grounded or inv_colors[:4]
                    ra["contrast_advice"] = (
                        f"Complementary in-stock tones for your space: {', '.join(ra['recommended_colors'][:4])}."
                    )
                ra["visual_observations"] = {
                    "source": "pixel_palette_analysis",
                    "confidence": 0.72,
                    "dominant_colors": ra.get("dominant_colors") or [],
                    "floor_tone": ra.get("floor_tone") or "Neutral",
                    "lighting": ra.get("lighting") or "balanced",
                }
                ra["ai_estimates"] = {
                    "source": "ai_estimate",
                    "estimated_size_suggestion": ra.get("recommended_size") or "8x10 ft",
                    "is_calibrated_measurement": False,
                }
                ra["design_recommendations"] = {
                    "recommended_colors": ra.get("recommended_colors") or [],
                    "inventory_checked": True,
                }
            return base
        except Exception:
            return _default_state(session_id)

    def save(self, session_id: str, state: Dict[str, Any]) -> Dict[str, Any]:
        now = time.time()
        state["updated_at"] = now
        state["preferences"] = _sync_preference_aliases(state["preferences"])
        ttl = 7 * 86400 if state.get("memory_consent") else SESSION_TTL_SECONDS
        state["expires_at"] = now + ttl
        with _LOCK, self._connect() as conn:
            self._purge_expired(conn)
            conn.execute(
                """
                INSERT INTO chat_sessions (session_id, state_json, expires_at)
                VALUES (?, ?, ?)
                ON CONFLICT(session_id) DO UPDATE SET
                    state_json = excluded.state_json,
                    expires_at = excluded.expires_at
                """,
                (session_id, json.dumps(state), state["expires_at"]),
            )
            conn.commit()
        return state

    def clear_session(self, session_id: str) -> None:
        with _LOCK, self._connect() as conn:
            conn.execute("DELETE FROM chat_sessions WHERE session_id = ?", (session_id,))
            conn.commit()


memory_store = SessionMemoryStore()


def _is_negated_term(msg_low: str, term: str) -> bool:
    """Check if `term` appears inside a negative clause like 'don't like navy' or 'no silk'."""
    for m in re.finditer(rf"\b{re.escape(term)}\b", msg_low):
        prefix = msg_low[max(0, m.start() - 42):m.start()]
        if re.search(r"(?:don't like|do not like|dislike|avoid|exclude|skip|without|not |no )\s*(?:the|any|some)?\s*(?:[\w,]+\s+){0,3}$", prefix):
            return True
    return False


def _add_unique(lst: List[str], value: str) -> None:
    if value and all(x.lower() != value.lower() for x in lst):
        lst.append(value)


def _remove_ci(lst: List[str], value: str) -> List[str]:
    return [x for x in lst if x.lower() != value.lower()]


def extract_and_apply_turn_updates(
    state: Dict[str, Any],
    message: str,
    image_base64: Optional[str] = None,
    selected_product_id: Optional[str] = None,
    feedback: Optional[Dict[str, Any]] = None,
    memory_consent: Optional[bool] = None,
) -> Dict[str, Any]:
    """Update only the structured fields affected by the latest customer message."""
    prefs = state["preferences"]
    msg = (message or "").strip()
    msg_low = msg.lower()
    state["latest_request"] = msg

    if memory_consent is not None:
        state["memory_consent"] = bool(memory_consent)

    if selected_product_id:
        state["selected_product_id"] = selected_product_id

    if image_base64:
        img_hash = hashlib.sha256(image_base64[:512].encode("utf-8", errors="ignore")).hexdigest()[:12]
        state["uploaded_image_ref"] = f"upload_{img_hash}"

    if feedback:
        rej_id = feedback.get("reject_product_id")
        if rej_id and rej_id not in state["rejected_product_ids"]:
            state["rejected_product_ids"].append(rej_id)
        for dc in feedback.get("disliked_colors") or feedback.get("excluded_colours") or []:
            _add_unique(prefs["excluded_colours"], dc.title())
            prefs["preferred_colours"] = _remove_ci(prefs["preferred_colours"], dc)

    # 1. Colours (distinguish positive vs negative preferences; never conflate navy with all blue)
    for c in _COLOR_TERMS:
        if not re.search(rf"\b{c}\b", msg_low):
            continue
        c_title = c.title()
        if _is_negated_term(msg_low, c):
            _add_unique(prefs["excluded_colours"], c_title)
            prefs["preferred_colours"] = _remove_ci(prefs["preferred_colours"], c_title)
            for prev_id in state.get("last_recommended_ids") or []:
                prod = get_product_by_id(prev_id)
                if prod and any(pc.lower() == c for pc in prod.get("colors", [])):
                    if prev_id not in state["rejected_product_ids"]:
                        state["rejected_product_ids"].append(prev_id)
        else:
            prefs["excluded_colours"] = _remove_ci(prefs["excluded_colours"], c_title)
            _add_unique(prefs["preferred_colours"], c_title)

    # Generic "don't like this colour" without naming a colour
    if any(p in msg_low for p in ("not this colour", "not this color")) and state["last_recommended_ids"]:
        top_id = state["last_recommended_ids"][0]
        if top_id not in state["rejected_product_ids"]:
            state["rejected_product_ids"].append(top_id)

    # 2. Styles (positive and negative)
    for st in _STYLE_TERMS:
        if not re.search(rf"\b{st}\b", msg_low):
            continue
        mapped = "Traditional" if st in {"persian", "oriental"} else st.title()
        if _is_negated_term(msg_low, st):
            _add_unique(prefs["excluded_styles"], mapped)
            prefs["preferred_styles"] = _remove_ci(prefs["preferred_styles"], mapped)
        else:
            prefs["excluded_styles"] = _remove_ci(prefs["excluded_styles"], mapped)
            _add_unique(prefs["preferred_styles"], mapped)

    # 3. Materials (positive and negative)
    for mat in _MATERIAL_TERMS:
        if not re.search(rf"\b{mat}\b", msg_low):
            continue
        m_title = mat.title()
        if _is_negated_term(msg_low, mat):
            _add_unique(prefs["excluded_materials"], m_title)
            prefs["preferred_materials"] = _remove_ci(prefs["preferred_materials"], m_title)
        else:
            prefs["excluded_materials"] = _remove_ci(prefs["excluded_materials"], m_title)
            _add_unique(prefs["preferred_materials"], m_title)

    # 4. Room type & dimensions (detect room dimensions before rug size so "room is 12x15" isn't treated as rug size)
    for rtype in ("living room", "bedroom", "dining room", "study", "office", "entryway"):
        if re.search(rf"\b{re.escape(rtype)}\b", msg_low):
            prefs["room_type"] = rtype.title()
            break

    dim_m = re.search(r"room\s*(?:is|size|measures?)?\s*(\d+(?:\.\d+)?)\s*(?:ft|feet|')?\s*(?:by|x|×)\s*(\d+(?:\.\d+)?)", msg_low)
    if dim_m:
        prefs["room_dimensions"] = f"{dim_m.group(1)}x{dim_m.group(2)} ft"

    # 5. Requested rug size (customer explicit size; ignore generic size-advice questions and room dimensions)
    is_size_question = any(p in msg_low for p in ("what size", "which size", "best size", "size would be best", "sizes would be best"))
    if not is_size_question and not dim_m:
        sm = re.search(r"(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)", msg_low)
        if sm:
            chosen_size = f"{sm.group(1)}x{sm.group(2)} ft"
            prefs["requested_size"] = chosen_size
            ra = state.get("room_analysis")
            if isinstance(ra, dict) and ra:
                ra.setdefault("customer_constraints", {})["preferred_size"] = chosen_size
                ra["recommended_size"] = chosen_size
                ra["size_source"] = "customer"

    # 6. Flooring & furniture (word-boundary matched to avoid substring false positives like "bed" in "bedroom" or "tile" in "versatile")
    for fc in _FLOORING_CUES:
        if re.search(rf"\b{re.escape(fc)}\b", msg_low):
            prefs["flooring"] = fc
            _add_unique(prefs["furniture_notes"], fc)
            break

    for furn in _FURNITURE_CUES:
        if re.search(rf"\b{re.escape(furn)}\b", msg_low):
            _add_unique(prefs["furniture_type"], furn)
            _add_unique(prefs["furniture_notes"], furn)

    for cue in ("small room", "look bigger"):
        if cue in msg_low:
            _add_unique(prefs["furniture_notes"], cue)

    # 7. Budget & premium bias (require currency/k or realistic rupee amount >= 500, and never match dimensions like "under 10 feet")
    bm = re.search(
        r"(?:under|below|max|within|upto|up to|budget(?:\s+of)?)\s*(₹|rs\.?|inr)?\s*(\d[\d,]*)(k?)(?!\s*(?:ft|feet|foot|cm|m|inch|inches|x|×)\b)",
        msg_low,
    )
    if bm:
        has_currency_or_k = bool(bm.group(1) or bm.group(3))
        val = int(bm.group(2).replace(",", ""))
        if bm.group(3) == "k":
            val *= 1000
        if has_currency_or_k or val >= 500:
            prefs["budget"] = val

    if any(k in msg_low for k in ("more premium", "more luxurious", "luxurious", "upgrade", "heirloom", "higher end")):
        prefs["premium_bias"] = True

    _sync_preference_aliases(prefs)

    summary_parts = []
    if prefs["room_type"]:
        summary_parts.append(f"Room: {prefs['room_type']}")
    if prefs["preferred_styles"]:
        summary_parts.append(f"Styles: {', '.join(prefs['preferred_styles'])}")
    if prefs["excluded_styles"]:
        summary_parts.append(f"Avoid styles: {', '.join(prefs['excluded_styles'])}")
    if prefs["furniture_type"]:
        summary_parts.append(f"Furniture: {', '.join(prefs['furniture_type'])}")
    if prefs["flooring"]:
        summary_parts.append(f"Flooring: {prefs['flooring']}")
    if prefs["requested_size"]:
        summary_parts.append(f"Requested size: {prefs['requested_size']}")
    if prefs["preferred_colours"]:
        summary_parts.append(f"Likes: {', '.join(prefs['preferred_colours'])}")
    if prefs["excluded_colours"]:
        summary_parts.append(f"Avoid colours: {', '.join(prefs['excluded_colours'])}")
    if prefs["preferred_materials"]:
        summary_parts.append(f"Materials: {', '.join(prefs['preferred_materials'])}")
    if prefs["excluded_materials"]:
        summary_parts.append(f"Avoid materials: {', '.join(prefs['excluded_materials'])}")
    if prefs["budget"]:
        summary_parts.append(f"Max ₹{prefs['budget']:,}")
    state["conversation_summary"] = " | ".join(summary_parts)

    return state
