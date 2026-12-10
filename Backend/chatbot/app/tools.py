"""
Selective Agent Tools for the Safina Carpets Luxury Rug Consultant.
Includes explicit tool execution status, latency tracking, and VIZDECK product linking.
"""

from __future__ import annotations

import time
from typing import Any, Dict, List
from urllib.parse import quote

from app.catalog import get_product_by_id
from app.recommender import recommend_rugs
from app.vector import as_retriever
from app.vision import analyze_uploaded_image

_retriever = None


def _get_retriever():
    global _retriever
    if _retriever is None:
        _retriever = as_retriever(k=4)
    return _retriever


def tool_analyze_room_or_rug_image(
    image_base64: str,
    query: str = "",
    session_state: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    """Analyze an uploaded room or rug photograph with customer constraint awareness."""
    t0 = time.perf_counter()
    prefs = (session_state or {}).get("preferences") or {}
    res = analyze_uploaded_image(
        image_base64=image_base64,
        user_query=query,
        customer_prefs=prefs,
    )
    res["tool_status"] = "error" if res.get("status") == "error" else "ok"
    res["latency_ms"] = round((time.perf_counter() - t0) * 1000, 1)
    return res


def tool_search_catalog_and_rank(
    query: str,
    session_state: Dict[str, Any],
    show_more: bool = False,
    top_k: int = 4,
) -> Dict[str, Any]:
    """Search real Medusa inventory and rank with hard constraints & documented scoring."""
    t0 = time.perf_counter()
    try:
        res = recommend_rugs(
            query=query,
            preferences=session_state.get("preferences") or {},
            room_analysis=session_state.get("room_analysis"),
            rejected_ids=session_state.get("rejected_product_ids") or [],
            previously_shown_ids=session_state.get("previously_shown_product_ids") or [],
            show_more=show_more,
            top_k=top_k,
        )
        res["tool_status"] = "unavailable" if res.get("catalog_status") == "service_unavailable" else "ok"
        res["latency_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        return res
    except Exception as exc:
        return {
            "recommendations": [],
            "catalog_status": "service_unavailable",
            "tool_status": "error",
            "error": str(exc),
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }


def tool_compare_rugs(
    product_ids: List[str],
    session_state: Dict[str, Any],
    query: str = "",
) -> Dict[str, Any]:
    """Compare 2-3 previously shown/selected rugs across price, size, material, and room compatibility."""
    t0 = time.perf_counter()
    candidates: List[Dict[str, Any]] = []
    seen = set()
    for pid in product_ids:
        if pid and pid not in seen:
            prod = get_product_by_id(pid)
            if prod and prod.get("in_stock", True):
                candidates.append(prod)
                seen.add(prod["id"])

    if len(candidates) < 2:
        rec_res = recommend_rugs(
            query=query or "luxury living room rug",
            preferences=session_state.get("preferences") or {},
            room_analysis=session_state.get("room_analysis"),
            rejected_ids=session_state.get("rejected_product_ids") or [],
            top_k=3,
        )
        if rec_res.get("catalog_status") == "service_unavailable":
            return {
                "items": [],
                "tool_status": "unavailable",
                "summary": "Live catalog service is temporarily unreachable for comparison.",
                "missing_info": [],
                "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
            }
        for rec in rec_res.get("recommendations", []):
            if rec["id"] not in seen:
                candidates.append(rec)
                seen.add(rec["id"])
            if len(candidates) >= 2:
                break

    if len(candidates) < 2:
        return {
            "items": candidates,
            "tool_status": "ok",
            "summary": "Only one matching in-stock rug is currently available to compare.",
            "trade_offs": [],
            "missing_info": ["Additional catalog options"],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }

    a, b = candidates[0], candidates[1]
    a_price = a.get("price_inr", 0)
    b_price = b.get("price_inr", 0)
    a_price_txt = f"₹{a_price:,}" if a_price > 0 else "Price on request"
    b_price_txt = f"₹{b_price:,}" if b_price > 0 else "Price on request"

    prefs = session_state.get("preferences") or {}
    room_analysis = session_state.get("room_analysis")

    a_is_silk = "silk" in (a.get("material") or "").lower()
    why_a = (
        f"{a['title']} ({a_price_txt}, {a['size']}, {a['material']}) offers "
        f"{'subtle silk lustre and intricate detailing' if a_is_silk else 'rich natural wool texture'} "
        f"in {', '.join(a.get('colors', [])[:3]) or 'heritage tones'}."
    )
    why_b = (
        f"{b['title']} ({b_price_txt}, {b['size']}, {b['material']}) provides an alternative aesthetic "
        f"in {', '.join(b.get('colors', [])[:3]) or 'complementary tones'} "
        f"with a {b.get('pattern', 'distinct')} motif"
        + (f" at ₹{abs(a_price - b_price):,} less." if b_price and a_price and b_price < a_price else ".")
    )

    missing_info: List[str] = []
    if not (prefs.get("requested_size") or prefs.get("preferred_size")) and not (room_analysis and room_analysis.get("recommended_size")):
        missing_info.append("Exact seating area dimensions (e.g. 6x9 ft vs 8x10 ft)")
    if (prefs.get("budget") is None and prefs.get("budget_max_inr") is None):
        missing_info.append("Target budget ceiling in INR")
    if not room_analysis and not (prefs.get("furniture_type") or prefs.get("furniture")) and not prefs.get("flooring"):
        missing_info.append("Flooring & sofa tone")

    rationale = (
        f"{a['title']} is the stronger match for your stated requirements"
        + (f" ({prefs.get('requested_size') or prefs.get('room_type')})" if (prefs.get("requested_size") or prefs.get("room_type")) else "")
        + "."
    )

    return {
        "tool_status": "ok",
        "items": [
            {
                "id": item["id"],
                "title": item["title"],
                "price_inr": item.get("price_inr", 0),
                "price_display": f"₹{item['price_inr']:,}" if item.get("price_inr", 0) > 0 else "Price on request",
                "size": item.get("size", "Standard"),
                "available_sizes": item.get("available_sizes", [item.get("size", "Standard")]),
                "material": item.get("material", ""),
                "technique": item.get("technique", ""),
                "style": item.get("style", ""),
                "colors": item.get("colors", []),
                "thumbnail": item.get("thumbnail", ""),
                "url": item.get("url", f"/purchase/{item['id']}"),
            }
            for item in candidates[:3]
        ],
        "recommended_pick": a["title"],
        "why_a": why_a,
        "why_b": why_b,
        "rationale": rationale,
        "missing_info": missing_info,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
    }


def tool_retrieve_brand_knowledge(query: str) -> Dict[str, Any]:
    """Retrieve Safina Carpets heritage, care, sizing, and policy excerpts from ChromaDB."""
    t0 = time.perf_counter()
    try:
        docs = _get_retriever().invoke(query)
        sources = []
        excerpts = []
        for i, d in enumerate(docs[:4]):
            fname = d.metadata.get("source", "Safina Knowledge Base").split("/")[-1]
            page = d.metadata.get("page")
            sources.append({"file": fname, "page": str(page) if page is not None else "n/a"})
            excerpts.append(f"[{i + 1}] {d.page_content}")
        return {
            "tool_status": "ok",
            "excerpts": excerpts,
            "sources": sources,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }
    except Exception as exc:
        return {
            "tool_status": "error",
            "excerpts": [],
            "sources": [],
            "error": str(exc),
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }


def tool_prepare_visualization(session_state: Dict[str, Any]) -> Dict[str, Any]:
    """Connect the selected or most recently shown product + room context to VIZDECK."""
    target_id = session_state.get("selected_product_id")
    if not target_id:
        last_ids = session_state.get("last_recommended_ids") or session_state.get("previously_shown_product_ids") or []
        target_id = last_ids[0] if last_ids else None

    prod = get_product_by_id(target_id) if target_id else None
    has_room = bool(session_state.get("uploaded_image_ref") or session_state.get("room_analysis"))

    params: List[str] = []
    if prod:
        if prod.get("thumbnail"):
            params.append(f"rugUrl={quote(prod['thumbnail'], safe='')}")
        params.append(f"productId={quote(prod['id'], safe='')}")
        params.append(f"rugName={quote(prod['title'], safe='')}")
    if has_room:
        params.append("useChatRoom=1")

    viz_href = "/visualizer" + (f"?{'&'.join(params)}" if params else "")
    return {
        "tool_status": "ok",
        "handoff_type": "visualizer",
        "selected_product": {
            "id": prod["id"],
            "title": prod["title"],
            "thumbnail": prod.get("thumbnail", ""),
            "size": prod.get("size", ""),
        } if prod else None,
        "has_room_image": has_room,
        "actions": [
            {
                "label": f"Preview {prod['title'][:28]} in Room (VIZDECK)" if prod else "Open Room Visualizer (VIZDECK)",
                "href": viz_href,
                "type": "navigate",
            }
        ],
    }


def tool_initiate_enquiry_or_handoff(query: str, session_state: Dict[str, Any]) -> Dict[str, Any]:
    """Prepare structured workflow actions for Rug Studio customisation, appointment booking, VIZDECK, or live agent."""
    q = (query or "").lower()
    wants_viz = any(k in q for k in ("visualise", "visualize", "vizdeck", "looks in my room", "in my room", "see how this rug"))
    if wants_viz:
        return tool_prepare_visualization(session_state)

    wants_custom = any(k in q for k in ("custom", "bespoke", "rug studio", "recolour", "recolor", "own size"))
    wants_appointment = any(k in q for k in ("appointment", "consult", "visit", "showroom", "call"))
    wants_human = any(k in q for k in ("human", "agent", "person", "representative", "speak to someone"))

    actions: List[Dict[str, str]] = []
    if wants_custom:
        actions.append({"label": "Open Safina Rug Studio", "href": "/rug-studio", "type": "navigate"})
    if wants_appointment:
        actions.append({"label": "Book Private Consultation", "href": "/appointment", "type": "navigate"})
    if wants_human or (not wants_custom and not wants_appointment):
        actions.append({"label": "Connect with Live Specialist", "href": "#agent-support", "type": "agent_tab"})

    return {
        "tool_status": "ok",
        "handoff_type": "custom_or_consultation" if (wants_custom or wants_appointment) else "human_agent",
        "actions": actions,
        "prefill_summary": session_state.get("conversation_summary") or query,
    }
