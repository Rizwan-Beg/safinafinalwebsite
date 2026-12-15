"""
Agentic LangGraph Architecture for Safina Carpets Luxury Rug Consultant.

Cleanly separates conversational `message` from structured `products` and `actions`:
  - When `products` are attached, `message` contains only a concise intro + room rationale (no duplicate tables/lists).
  - Handles `product_detail` ("Tell me about this rug.") without re-triggering product grid searches.
  - Formats company & policy answers cleanly in Markdown grounded in DOCS.pdf.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, TypedDict

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from langgraph.graph import END, StateGraph

from app.catalog import get_product_by_id
from app.config import GROQ_API_KEY, LLM_MODEL
from app.memory import extract_and_apply_turn_updates, memory_store
from app.prompts import CONSULTANT_SYNTHESIS_PROMPT, SYSTEM_PROMPT
from app.tools import (
    tool_analyze_room_or_rug_image,
    tool_compare_rugs,
    tool_initiate_enquiry_or_handoff,
    tool_prepare_visualization,
    tool_retrieve_brand_knowledge,
    tool_search_catalog_and_rank,
)

_llm = None


def get_llm():
    global _llm
    if _llm is None:
        if not GROQ_API_KEY:
            raise RuntimeError("GROQ_API_KEY is not configured")
        _llm = ChatGroq(
            groq_api_key=GROQ_API_KEY,
            model_name=LLM_MODEL,
            temperature=0.25,
            max_tokens=900,
            request_timeout=25,
        )
    return _llm


_GREETING_RE = re.compile(
    r"^(hi+|hello+|hey+|helo+|hola|namaste|salam|good\s*(morning|afternoon|evening)|howdy|thanks|thank\s+you|ok|okay|got\s+it)[\s!.,?]*$",
    re.IGNORECASE,
)

_BRAND_POLICY_RE = re.compile(
    r"\b(safina|about\s+us|who\s+are\s+you|your\s+company|company|heritage|founded|1970|sayeed|shahid|rizwan|"
    r"deliver(?:y|ed|ing)?|shipping|ship|returns?|refunds?|exchanges?|payments?|pay|warranty|"
    r"custom\s+orders?|turnaround|clean(?:ing)?|wash(?:ing)?|vacuum|care|stain|cm|centimet(?:er|re)s?|"
    r"polic(?:y|ies)|certificate|authenticity|repair|restoration|showroom)\b",
    re.IGNORECASE,
)

_CATALOG_DOMAIN_RE = re.compile(
    r"\b(rugs?|carpets?|runners?|kilims?|dhurries?|mats?|floor(?:ing|s)?|colou?rs?|palettes?|shades?|tones?|"
    r"wool|silk|cotton|jute|bamboo|viscose|hand[-\s]?knotted|tufted|handmade|artisan|"
    r"traditional|modern|transitional|tribal|berber|persian|mughal|oriental|afghani|hamadan|ottoman|"
    r"medallion|floral|geometric|abstract|minimalist|premium|luxur(?:y|ious)|"
    r"living\s+room|bedrooms?|dining\s+room|hallways?|offices?|sofas?|couches?|marble|hardwood|tiles?|"
    r"walnut|oak|teak|furniture|interiors?|decor|sizes?|dimensions?|bigger|smaller|brighter|darker|"
    r"budget|price|cost|inr|rs\.?|feet|ft|"
    r"navy|ivory|burgundy|emerald|ruby|terracotta|beige|cream|sage|gold|blue|green|red|grey|gray|black|white|brown|camel|sand|teal|blush|maroon)\b"
    r"|\b\d+(?:\.\d+)?\s*[xX×]\s*\d+(?:\.\d+)?\b|(?:under|below)\s+₹?\s*\d|₹\s*\d",
    re.IGNORECASE,
)

_CONTEXT_FOLLOWUP_RE = re.compile(
    r"\b(cheaper|less\s+expensive|more\s+expensive|other|another|next|yes|yeah|sure|both|first|second|"
    r"same\s+room|that\s+room|this\s+room|similar|option|options|pieces?|items?|recommend(?:ed)?|"
    r"suitable|complement|match|contrast|lighter|darker|softer)\b",
    re.IGNORECASE,
)

_SIZE_ADVICE_RE = re.compile(
    r"\b(what\s+sizes?|which\s+sizes?|what\s+size\s+rug|best\s+size|sizes?\s+would\s+be\s+best|how\s+big\s+should|size\s+guide)\b",
    re.IGNORECASE,
)

_DESIGN_ADVICE_RE = re.compile(
    r"^(what\s+colou?rs?|which\s+colou?rs?|how\s+should\s+i\s+(?:style|pair|match)|what\s+goes\s+with)\b",
    re.IGNORECASE,
)

_PRODUCT_DETAIL_RE = re.compile(
    r"\b(tell\s+me\s+about\s+this\s+rug|about\s+this\s+rug|more\s+about\s+this\s+rug|details?\s+(?:on|about|of)\s+this\s+rug|explain\s+this\s+rug|describe\s+this\s+rug)\b",
    re.IGNORECASE,
)

_VISUALIZE_RE = re.compile(
    r"\b(visuali[sz]e|vizdeck|looks?\s+in\s+my\s+room|see\s+how\s+this\s+rug|show\s+this\s+rug\s+in\s+my\s+room|preview\s+in\s+(?:my\s+)?room|try\s+in\s+(?:my\s+)?room)\b",
    re.IGNORECASE,
)

_SHOW_MORE_RE = re.compile(
    r"\b(show\s+me\s+more|more\s+options|more\s+rugs|other\s+options|different\s+options|anything\s+else|next\s+options)\b",
    re.IGNORECASE,
)

_DIRECT_SHOW_RE = re.compile(
    r"\b(give me rugs|show me rugs|show rugs|show options|give me options|just show|directly|see products|browse rugs|recommend)\b",
    re.IGNORECASE,
)

_VAGUE_DISCOVERY_RE = re.compile(
    r"^(i\s*(am|'m)\s*looking\s*for\s*a\s*rug|need\s*a\s*rug|help\s*me\s*find\s*a\s*rug|looking\s*for\s*carpets?)[\s!.,?]*$",
    re.IGNORECASE,
)


class ConsultantState(TypedDict):
    session_id: str
    message: str
    history: List[Any]
    image_base64: Optional[str]
    selected_product_id: Optional[str]
    feedback: Optional[Dict[str, Any]]
    memory_consent: Optional[bool]
    allow_llm_synthesis: bool

    session_state: Dict[str, Any]
    intent: str
    show_more: bool
    tools_used: List[str]
    tool_statuses: Dict[str, str]
    catalog_status: str
    no_new_options: bool

    room_analysis_result: Optional[Dict[str, Any]]
    recommendations: List[Dict[str, Any]]
    comparison: Optional[Dict[str, Any]]
    selected_product_detail: Optional[Dict[str, Any]]
    brand_excerpts: List[str]
    sources: List[Dict[str, str]]
    handoff_action: Optional[Dict[str, Any]]
    clarification_needed: bool

    answer: str
    suggested_followups: List[str]


def node_update_memory(state: ConsultantState) -> Dict[str, Any]:
    sess = memory_store.get(state["session_id"])
    sess = extract_and_apply_turn_updates(
        sess,
        message=state["message"],
        image_base64=state.get("image_base64"),
        selected_product_id=state.get("selected_product_id"),
        feedback=state.get("feedback"),
        memory_consent=state.get("memory_consent"),
    )
    return {
        "session_state": sess,
        "tools_used": [],
        "tool_statuses": {},
        "catalog_status": "not_run",
        "show_more": False,
        "no_new_options": False,
        "selected_product_detail": None,
    }


def node_route_intent(state: ConsultantState) -> Dict[str, Any]:
    msg = (state["message"] or "").strip()
    msg_low = msg.lower()
    sess = state["session_state"]
    has_image = bool(state.get("image_base64"))

    if has_image:
        return {"intent": "vision", "clarification_needed": False}

    if _GREETING_RE.match(msg):
        return {"intent": "greeting", "clarification_needed": False}

    # 1. Single-product detail question ("Tell me about this rug.")
    if _PRODUCT_DETAIL_RE.search(msg_low):
        return {"intent": "product_detail", "clarification_needed": False}

    # 2. Visualisation request
    if _VISUALIZE_RE.search(msg_low):
        return {"intent": "visualize", "clarification_needed": False}

    # 3. Size advice question (no product retrieval)
    if _SIZE_ADVICE_RE.search(msg_low) and not re.search(r"\b(show\s+me|find|give\s+me)\b", msg_low):
        return {"intent": "size_advice", "clarification_needed": False}

    # 4. Pure design consultation question (no product retrieval)
    if _DESIGN_ADVICE_RE.search(msg_low) and not re.search(r"\b(show\s+me|find|give\s+me|rugs?\s+that|recommend)\b", msg_low):
        return {"intent": "design_advice", "clarification_needed": False}

    # 5. Company & policy knowledge queries (must precede generic 'carpet'/'custom' matches)
    brand_kw = bool(_BRAND_POLICY_RE.search(msg_low)) or (
        "history" in msg_low and any(w in msg_low for w in ("safina", "company", "brand", "rug", "carpet"))
    )
    discovery_intent_kw = any(k in msg_low for k in (
        "show me", "find ", "recommend", "suggest", "give me", "under ", "budget",
        "price", "walnut", "oak", "teak", "sofa", "marble", "bigger", "smaller",
        "contrast", "more premium", "luxurious", "similar", "i prefer",
        "this room", "that room", "same room",
    ))
    has_rug_discovery_target = discovery_intent_kw and (
        bool(_CATALOG_DOMAIN_RE.search(msg_low)) or bool(_CONTEXT_FOLLOWUP_RE.search(msg_low))
    )
    if brand_kw and not has_rug_discovery_target:
        return {"intent": "brand_rag", "clarification_needed": False}

    # 6. Product comparison
    if any(k in msg_low for k in ("compare", "comparison", " vs ", "versus", "difference between", "which of these", "which option", "first two")):
        return {"intent": "compare", "clarification_needed": False}

    # 7. Follow-up "Show me more"
    if _SHOW_MORE_RE.search(msg_low):
        return {"intent": "follow_up_more", "show_more": True, "clarification_needed": False}

    # 8. Negative preference / filter statement
    is_negative_filter = bool(
        re.search(r"\b(don't like|do not like|dislike|avoid|exclude|skip|no\s+\w+\s+rugs?)\b", msg_low)
    )
    if is_negative_filter and not _DIRECT_SHOW_RE.search(msg_low):
        if sess.get("previously_shown_product_ids"):
            return {"intent": "catalog", "clarification_needed": False}
        return {"intent": "filter", "clarification_needed": False}

    # 9. Explicit product discovery
    if _DIRECT_SHOW_RE.search(msg_low):
        return {"intent": "catalog", "clarification_needed": False}

    # 10. Customisation / appointment / human handoff
    if any(k in msg_low for k in ("customise", "customize", "custom rug", "book a", "private consultation", "appointment", "speak to an agent", "human agent", "live agent")):
        return {"intent": "handoff", "clarification_needed": False}

    prefs = sess.get("preferences") or {}
    has_context = any([
        prefs.get("preferred_styles"),
        prefs.get("preferred_colours"),
        prefs.get("excluded_colours"),
        prefs.get("preferred_materials"),
        prefs.get("requested_size"),
        prefs.get("room_type"),
        prefs.get("flooring"),
        prefs.get("furniture_type"),
        prefs.get("budget"),
        sess.get("room_analysis"),
    ])

    if _VAGUE_DISCOVERY_RE.match(msg) and not has_context:
        return {"intent": "clarify", "clarification_needed": True}

    if _CATALOG_DOMAIN_RE.search(msg_low) or (has_context and _CONTEXT_FOLLOWUP_RE.search(msg_low)):
        return {"intent": "catalog", "clarification_needed": False}

    return {"intent": "off_topic", "clarification_needed": False}


def _route_edge(state: ConsultantState) -> str:
    return state["intent"]


def node_run_vision(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("analyze_room_or_rug_image")

    sess = dict(state["session_state"])
    analysis = tool_analyze_room_or_rug_image(
        image_base64=state["image_base64"] or "",
        query=state["message"],
        session_state=sess,
    )
    tool_statuses["analyze_room_or_rug_image"] = analysis.get("tool_status", "ok")

    if analysis.get("status") != "error":
        sess["room_analysis"] = analysis
    return {
        "room_analysis_result": analysis,
        "session_state": sess,
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_catalog(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("search_catalog_and_rank")
    sess = dict(state["session_state"])
    is_more = bool(state.get("show_more"))

    res = tool_search_catalog_and_rank(
        query=state["message"],
        session_state=sess,
        show_more=is_more,
        top_k=4,
    )
    tool_statuses["search_catalog_and_rank"] = res.get("tool_status", "ok")
    recs = res.get("recommendations", [])

    if recs:
        new_ids = [r["id"] for r in recs]
        sess["last_recommended_ids"] = new_ids
        shown = list(sess.get("previously_shown_product_ids") or [])
        for pid in new_ids:
            if pid not in shown:
                shown.append(pid)
        sess["previously_shown_product_ids"] = shown

    ra = state.get("room_analysis_result") or sess.get("room_analysis")
    cust_size = (sess.get("preferences") or {}).get("requested_size")
    if isinstance(ra, dict) and ra and ra.get("status") != "error" and cust_size:
        ra.setdefault("customer_constraints", {})["preferred_size"] = cust_size
        ra["recommended_size"] = cust_size
        ra["size_source"] = "customer"
        sess["room_analysis"] = ra

    return {
        "recommendations": recs,
        "catalog_status": res.get("catalog_status", "ok"),
        "no_new_options": bool(res.get("no_new_options", False)),
        "room_analysis_result": ra if ra else None,
        "session_state": sess,
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_product_detail(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("inspect_selected_product")
    sess = state["session_state"]

    target_id = sess.get("selected_product_id")
    if not target_id:
        last_ids = sess.get("last_recommended_ids") or sess.get("previously_shown_product_ids") or []
        target_id = last_ids[0] if last_ids else None

    prod = get_product_by_id(target_id) if target_id else None
    tool_statuses["inspect_selected_product"] = "ok" if prod else "not_found"
    return {
        "selected_product_detail": prod,
        "recommendations": [],
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_compare(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("compare_rugs")
    sess = state["session_state"]

    candidate_ids: List[str] = []
    if sess.get("selected_product_id"):
        candidate_ids.append(sess["selected_product_id"])
    for pid in sess.get("last_recommended_ids") or sess.get("previously_shown_product_ids") or []:
        if pid not in candidate_ids:
            candidate_ids.append(pid)

    comp = tool_compare_rugs(
        product_ids=candidate_ids[:3],
        session_state=sess,
        query=state["message"],
    )
    tool_statuses["compare_rugs"] = comp.get("tool_status", "ok")
    return {
        "comparison": comp,
        "recommendations": [],
        "catalog_status": "service_unavailable" if comp.get("tool_status") == "unavailable" else "ok",
        "room_analysis_result": sess.get("room_analysis") or None,
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_brand_rag(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("retrieve_brand_knowledge")
    rag_res = tool_retrieve_brand_knowledge(state["message"])
    tool_statuses["retrieve_brand_knowledge"] = rag_res.get("tool_status", "ok")
    return {
        "brand_excerpts": rag_res.get("excerpts", []),
        "sources": rag_res.get("sources", []),
        "recommendations": [],
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_visualize(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("open_vizdeck_visualizer")
    action = tool_prepare_visualization(state["session_state"])
    tool_statuses["open_vizdeck_visualizer"] = action.get("tool_status", "ok")
    return {
        "handoff_action": action,
        "recommendations": [],
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def node_run_handoff(state: ConsultantState) -> Dict[str, Any]:
    tools_used = list(state.get("tools_used") or [])
    tool_statuses = dict(state.get("tool_statuses") or {})
    tools_used.append("initiate_enquiry_or_handoff")
    action = tool_initiate_enquiry_or_handoff(state["message"], state["session_state"])
    tool_statuses["initiate_enquiry_or_handoff"] = action.get("tool_status", "ok")
    return {
        "handoff_action": action,
        "recommendations": [],
        "tools_used": tools_used,
        "tool_statuses": tool_statuses,
    }


def _format_verified_brand_markdown(msg_low: str, excerpts: List[str]) -> str:
    """Format grounded DOCS.pdf information with clean Markdown headings & lists."""
    if any(k in msg_low for k in ("delivery", "shipping", "ship", "return", "refund", "payment", "custom order")):
        return (
            "### Safina Carpets – Delivery, Returns & Payment Policy\n\n"
            "**Shipping & Delivery**\n"
            "- **Standard-Sized Carpets:** Free worldwide shipping; delivery typically takes **7–14 days** depending on location.\n"
            "- **Custom Carpets:** Require a minimum of **2+ months** for bespoke production, plus shipping time.\n"
            "- **International Destinations:** Ships globally including India, USA, Europe, the Middle East, and Asia, with email tracking provided upon dispatch.\n\n"
            "**Returns & Exchanges**\n"
            "- **Standard Carpets:** **15-day** return or exchange policy; refunds are processed within **5–7 business days** after inspection.\n"
            "- **Custom Carpets:** Non-refundable unless there is a manufacturing defect.\n"
            "- **Damaged Arrivals:** Contact support promptly for a replacement or refund.\n\n"
            "**Accepted Payments**\n"
            "- Credit/debit cards, PayPal, bank transfers, international payments, and Razorpay (UPI, Cards, NetBanking & Wallets in INR)."
        )

    if any(k in msg_low for k in ("safina", "about", "company", "heritage", "history", "who are you")):
        return (
            "### About Safina Carpets (Est. 1970)\n\n"
            "- **Heritage:** Founded in **1970** by **Sayeed Beg** as a carpet wholesale business in India, expanded internationally by **Shahid Beg**, and carried forward today by **Rizwan Beg**.\n"
            "- **Craftsmanship:** Skilled Indian artisans craft handmade wool and silk carpets (alongside curated machine-made options) featuring Mughal, Persian, Afghani, Hamadan, Parda, Overall, and Round motifs.\n"
            "- **Bespoke & Authenticity:** Every handmade carpet includes a certificate of authenticity. Custom sizes, colours, and designs are available via **Safina Rug Studio**, alongside repair and restoration services."
        )

    excerpt_clean = "\n".join(f"- {e.split('] ', 1)[-1].strip()}" for e in excerpts[:2])
    return f"### Safina Carpets Information\n\n{excerpt_clean[:650]}"


def _build_deterministic_answer(state: ConsultantState) -> str:
    intent = state["intent"]
    recs = state.get("recommendations") or []
    comp = state.get("comparison")
    room = state.get("room_analysis_result") or state["session_state"].get("room_analysis")
    brand = state.get("brand_excerpts") or []
    handoff = state.get("handoff_action")
    catalog_status = state.get("catalog_status", "ok")
    prefs = state["session_state"].get("preferences") or {}
    msg_low = (state["message"] or "").lower()

    if intent == "greeting":
        if any(w in msg_low for w in ("thank", "got it", "okay", "ok")):
            return (
                "You're very welcome! Let me know whenever you'd like to explore more Safina rugs, "
                "check sizing or styling advice, or preview a carpet in your space."
            )
        return (
            "Welcome to Safina Carpets (Est. 1970). Share a photo of your room, ask for sizing or colour advice, "
            "or tell me what style you'd like to explore."
        )

    if intent == "off_topic":
        return (
            "I'm Safina Carpets' dedicated rug & interior design consultant, so I can only assist with **carpets, rugs, room styling, sizing, VIZDECK visualisations, custom orders, and Safina store policies**. "
            "Would you like help choosing a rug for your space or checking our collection?"
        )

    if intent == "clarify":
        return (
            "Which room are you styling, and do you prefer **Traditional** or **Modern** designs? "
            "(Or tap **Show me rugs directly** below to browse our in-stock collection right away.)"
        )

    if intent == "size_advice":
        room_dims = prefs.get("room_dimensions")
        lines = [
            "### Living-Room Rug Sizing Guidelines\n",
            "- **5×8 ft:** Best for compact living rooms or apartment seating nooks.",
            "- **6×9 ft:** Ideal for smaller seating arrangements (front legs of the sofa resting on the rug).",
            "- **8×10 ft:** Fits many medium-sized living rooms, anchoring a standard sofa, coffee table, and side chairs.",
            "- **9×12 ft:** Recommended for larger or open-plan living rooms so all major furniture legs sit comfortably on the carpet.\n",
            "**Placement Tip:** Place at least the front 6–8 inches of your sofa and chairs on the rug, leaving 12–18 inches of bare floor around the perimeter. *(Note: **2×3 ft** is an accent or entryway size only, not a substitute for a main living-room rug.)*",
        ]
        if not room_dims:
            lines.append("\nShare your **room or seating-area dimensions** (e.g., `12x15 ft`) if you'd like a tailored proportion check. *(An ordinary photo without a scale reference cannot confirm exact room measurements.)*")
        return "\n".join(lines)

    if intent == "design_advice":
        furn = prefs.get("furniture_type") or []
        if "walnut" in msg_low or "walnut" in furn:
            return (
                "### Colour Guidance for Walnut Furniture\n\n"
                "Walnut carries rich, warm chocolate-brown undertones. To highlight the wood grain cleanly:\n"
                "- **Light Neutrals (Ivory, Cream, Warm Beige):** Add brightness and crisp contrast around dark walnut legs.\n"
                "- **Deep Cool Tones (Navy, Slate, Emerald):** Balance walnut's warmth with tailored depth.\n"
                "- **Muted Warm Accents (Burgundy, Gold, Sage):** Echo the wood's richness without overwhelming the room.\n\n"
                "Ask *\"Show me rugs that complement walnut furniture\"* whenever you're ready to browse matching pieces."
            )
        return (
            "### Interior Design Guidance\n\n"
            "- **Dark Floors & Furniture:** Pair with light ivory, cream, or sage rugs to keep the space airy.\n"
            "- **Neutral Beige & Marble Spaces:** Anchor the seating area with structured motifs in navy, burgundy, emerald, or warm gold."
        )

    if intent == "product_detail":
        prod = state.get("selected_product_detail")
        if not prod:
            return (
                "I don't have a specific rug selected yet. Open any product page or ask me to show rugs first, "
                "and then ask *\"Tell me about this rug\"* for full craftsmanship and room-pairing details."
            )
        price_txt = f"₹{prod['price_inr']:,}" if prod.get("price_inr", 0) > 0 else "Price on request"
        colours_txt = ", ".join(prod.get("colors") or []) or "Multi-tone"
        sizes_txt = ", ".join(prod.get("available_sizes") or [prod.get("size", "Standard")])
        tech = str(prod.get("technique", "Hand-Knotted")).strip()
        mat = str(prod.get("material", "Wool")).strip()
        craft_txt = mat if (tech and tech.lower() in mat.lower()) else f"{tech} {mat}".strip()
        return (
            f"### {prod['title']}\n\n"
            f"{prod.get('description') or 'Crafted by Safina Carpets artisans with heritage detailing.'}\n\n"
            f"- **Construction & Material:** {craft_txt}\n"
            f"- **Style & Motif:** {prod.get('style', 'Traditional')} · {prod.get('pattern', 'Classic')}\n"
            f"- **Palette:** {colours_txt}\n"
            f"- **Available Sizes & Price:** {sizes_txt} · **{price_txt}**\n"
            f"- **Care & Placement:** Vacuum regularly without a beater bar, spot clean gently with mild detergent, and position front furniture legs 6–8 inches onto the pile."
        )

    if intent == "filter":
        excl = prefs.get("excluded_colours") or []
        return (
            f"Understood — I've excluded **{', '.join(excl) or 'that preference'}** from your recommendations while keeping your other preferences intact. "
            "Ask me to show matching rugs whenever you're ready."
        )

    if intent == "visualize":
        sel = (handoff or {}).get("selected_product")
        if sel:
            room_note = " with your uploaded room photo" if (handoff or {}).get("has_room_image") else ""
            return f"You can preview **{sel['title']}** ({sel.get('size', '')}) directly in your space{room_note} using the **Room Visualizer (VIZDECK)** button below."
        return "Open **Room Visualizer (VIZDECK)** below to preview any Safina rug directly on your room floor."

    if catalog_status == "service_unavailable":
        return (
            "Our live product catalog service is temporarily unreachable, so I cannot verify inventory or prices right now. "
            "Please try again in a moment or switch to **Agent Support**."
        )

    if state.get("no_new_options"):
        return (
            "All currently available in-stock Safina rugs matching your filters have already been shown above. "
            "Your preferences remain saved—try widening your size or budget, or explore **Safina Rug Studio** for custom dimensions."
        )

    # IMPORTANT (Issue 1 & 3): When product cards ARE attached (`recs` non-empty),
    # do NOT repeat product titles, prices, sizes, materials, or a Markdown table!
    if recs:
        count = len(recs)
        noun = "rug" if count == 1 else "rugs"
        intro_parts: List[str] = []

        if room and isinstance(room, dict) and room.get("status") == "error":
            intro_parts.append(f"**Image Note:** {room.get('error', 'Could not analyze that image.')}")
        elif room and isinstance(room, dict) and room.get("mode"):
            if room.get("mode") == "rug":
                intro_parts.append(f"**Visual Analysis:** {room.get('summary', '')}")
            else:
                vis = room.get("visual_observations") or {}
                cust_size = prefs.get("requested_size") or (room.get("customer_constraints") or {}).get("preferred_size")
                size_note = (
                    f"Using your requested **{cust_size}** sizing."
                    if cust_size
                    else "Using an uncalibrated visual proportion estimate (share exact room measurements anytime)."
                )
                intro_parts.append(
                    f"**Room Observations:** Detected {', '.join(vis.get('dominant_colors', room.get('dominant_colors', []))[:3])} tones "
                    f"with a {vis.get('floor_tone', room.get('floor_tone', 'neutral'))} floor tone and {vis.get('lighting', 'balanced')} lighting. {size_note}"
                )

        fallback_banner = next((r.get("fallback_note") for r in recs if r.get("fallback_note")), None)
        if fallback_banner:
            intro_parts.append(f"I found **{count} {noun}** as the closest in-stock matches ({fallback_banner.lower()}). Full specifications and fit breakdowns are on each card below.")
        elif intent == "follow_up_more":
            intro_parts.append(f"Here are **{count} more {noun}** from our verified inventory matching your preferences. Explore the cards below for sizes, materials, and fit details.")
        else:
            room_phrase = f" for your {prefs['room_type'].lower()}" if prefs.get("room_type") else ""
            intro_parts.append(f"I found **{count} {noun}** from our verified collection{room_phrase}. Their tones, weave, and proportions are tailored to your criteria—see each card below for full details and match scores.")

        return "\n\n".join(intro_parts)

    if comp:
        if comp.get("tool_status") == "unavailable":
            return "Our live product catalog is temporarily unavailable to complete this comparison."
        if comp.get("items") and len(comp["items"]) >= 2:
            a, b = comp["items"][0], comp["items"][1]
            rows = [
                "### Side-by-Side Rug Comparison\n",
                f"| Feature | {a['title']} | {b['title']} |",
                "| --- | --- | --- |",
                f"| **Price** | {a.get('price_display', 'Price on request')} | {b.get('price_display', 'Price on request')} |",
                f"| **Size** | {a.get('size', 'Standard')} | {b.get('size', 'Standard')} |",
                f"| **Material** | {a.get('material', 'Wool')} | {b.get('material', 'Wool')} |",
                f"| **Style** | {a.get('style', 'Heritage')} | {b.get('style', 'Heritage')} |",
                f"| **Colours** | {', '.join(a.get('colors') or []) or 'Multi'} | {', '.join(b.get('colors') or []) or 'Multi'} |\n",
                f"- **Option A:** {comp.get('why_a')}",
                f"- **Option B:** {comp.get('why_b')}",
                f"- **Recommendation:** {comp.get('rationale')}",
            ]
            if comp.get("missing_info"):
                rows.append(f"- **To confirm 100%:** {', '.join(comp['missing_info'])}.")
            return "\n".join(rows)
        if comp.get("summary"):
            return comp["summary"]

    if handoff:
        return (
            "You can launch **Safina Rug Studio**, book a **Private Consultation**, or speak with our **Live Specialist** using the options below."
        )

    if brand or intent == "brand_rag":
        return _format_verified_brand_markdown(msg_low, brand)

    return (
        "No matching in-stock rugs were found for your current criteria. Try adjusting one preference or connect with **Agent Support** for bespoke options."
    )


def _is_response_grounded(answer: str, state: ConsultantState) -> bool:
    recs = state.get("recommendations") or []
    low = answer.lower()

    promise_phrases = ("let me retrieve", "i will search the catalog", "let me check our inventory", "i'll fetch the products")
    if any(p in low for p in promise_phrases):
        return False

    # Enforce Issue 1 & 3: When product cards exist, LLM text MUST NOT duplicate them as a table or repeat titles/prices
    if recs:
        if "|" in answer and "---" in answer:
            return False
        if re.search(r"₹\s?[\d,]+", answer):
            return False
        title_hits = sum(1 for r in recs if r["title"].lower()[:14] in low)
        if title_hits >= 1:
            return False

    # Enforce Issue 4: never claim unsupported marketing hyperbole
    if state["intent"] == "brand_rag":
        if "leading global brand" in low or "world's #1" in low or "lifetime warranty" in low:
            return False

    return True


def _build_suggested_followups(state: ConsultantState) -> List[str]:
    intent = state["intent"]
    recs = state.get("recommendations") or []

    if intent == "off_topic":
        return ["Show me traditional rugs for my living room", "What sizes would be best for my living room?", "What is your delivery policy?"]
    if intent == "size_advice":
        return ["Show me 8x10 rugs", "Show me 6x9 rugs", "What colours complement walnut furniture?"]
    if intent == "design_advice":
        return ["Show me rugs that complement walnut furniture", "What sizes would be best for my living room?", "Give me rugs directly"]
    if intent == "product_detail":
        return ["Can I see how this rug looks in my room?", "Compare the top two rugs", "Show me more options"]
    if intent == "brand_rag":
        return ["Show me traditional rugs for my living room", "What sizes would be best for my living room?", "Book a private consultation"]
    if intent == "filter":
        return ["Show me matching rugs", "I prefer ivory and burgundy", "What sizes would be best for my living room?"]
    if intent == "clarify":
        return ["Show me rugs directly", "Traditional rugs for a living room", "Show premium wool rugs under ₹50,000"]
    if recs:
        return ["Compare the top two rugs", "Show me more options", "Can I see how this rug looks in my room?"]
    if state.get("comparison"):
        return ["Can I see how this rug looks in my room?", "Show me more options", "Book a private consultation"]
    return ["Show me 8x10 rugs", "What sizes would be best for my living room?", "What is your delivery policy?"]


def node_synthesize_response(state: ConsultantState) -> Dict[str, Any]:
    sess = state["session_state"]
    recs = state.get("recommendations") or []
    comp = state.get("comparison")
    room = state.get("room_analysis_result") or sess.get("room_analysis")
    brand = state.get("brand_excerpts") or []
    handoff = state.get("handoff_action")
    catalog_status = state.get("catalog_status", "ok")

    memory_store.save(state["session_id"], sess)

    vision_errored = bool(isinstance(room, dict) and room.get("status") == "error")
    deterministic_intents = {"greeting", "clarify", "size_advice", "design_advice", "filter", "visualize", "off_topic"}
    if (
        state["intent"] in deterministic_intents
        or catalog_status == "service_unavailable"
        or state.get("no_new_options")
        or vision_errored
        or not state.get("allow_llm_synthesis", True)
        or not GROQ_API_KEY
    ):
        answer = _build_deterministic_answer(state)
        return {
            "answer": answer,
            "suggested_followups": _build_suggested_followups(state),
        }

    selected_prod = state.get("selected_product_detail") or (
        get_product_by_id(sess["selected_product_id"]) if sess.get("selected_product_id") else None
    )
    selected_block = (
        f"Selected Rug:\n{selected_prod['title']} | ₹{selected_prod['price_inr']:,} | {selected_prod['size']} | {selected_prod['material']} | {selected_prod.get('description', '')}\n"
        if selected_prod
        else ""
    )
    room_block = f"Room/Image Analysis:\n{room}\n" if (isinstance(room, dict) and room.get("mode")) else ""
    catalog_block = (
        f"Product Cards Attached: {len(recs)} verified in-stock rugs matching criteria ({', '.join(set(r['style'] for r in recs))}, {', '.join(set(r['material'] for r in recs))}). "
        "Write ONLY a 1–3 sentence introduction without repeating titles, prices, sizes, or tables.\n"
        if recs
        else ""
    )
    comp_block = f"Comparison Analysis:\n{comp}\n" if comp else ""
    brand_block = "Safina Knowledge Excerpts:\n" + "\n".join(brand) + "\n" if brand else ""
    handoff_block = f"Workflow Actions Available:\n{handoff}\n" if handoff else ""

    recent_turns = []
    for msg in (state.get("history") or [])[-6:]:
        role = "Customer" if isinstance(msg, HumanMessage) else "Consultant"
        txt = str(getattr(msg, "content", "") or "").strip()[:300]
        if txt:
            recent_turns.append(f"{role}: {txt}")
    history_summary = " | ".join(recent_turns)
    base_summary = sess.get("conversation_summary") or "None supplied yet"
    combined_summary = f"{base_summary}\nRecent turns: {history_summary}" if history_summary else base_summary

    prompt = CONSULTANT_SYNTHESIS_PROMPT.format(
        message=f"<user_message>{str(state['message'])[:2000]}</user_message>",
        intent=state["intent"],
        has_product_cards="true" if recs else "false",
        session_summary=combined_summary,
        selected_product_block=selected_block,
        room_analysis_block=room_block,
        catalog_block=catalog_block,
        comparison_block=comp_block,
        brand_context_block=brand_block,
        handoff_block=handoff_block,
    )

    try:
        resp = get_llm().invoke([
            SystemMessage(content=SYSTEM_PROMPT),
            HumanMessage(content=prompt),
        ])
        candidate = (resp.content or "").strip()
        if candidate and _is_response_grounded(candidate, state):
            answer = candidate
        else:
            answer = _build_deterministic_answer(state)
    except Exception as exc:
        print(f"[Chatbot] LLM synthesis fallback: {exc}")
        answer = _build_deterministic_answer(state)

    return {
        "answer": answer,
        "suggested_followups": _build_suggested_followups(state),
    }


def build_agent_graph():
    g = StateGraph(ConsultantState)
    g.add_node("update_memory", node_update_memory)
    g.add_node("route_intent", node_route_intent)
    g.add_node("vision", node_run_vision)
    g.add_node("catalog", node_run_catalog)
    g.add_node("product_detail", node_run_product_detail)
    g.add_node("compare", node_run_compare)
    g.add_node("brand_rag", node_run_brand_rag)
    g.add_node("visualize", node_run_visualize)
    g.add_node("handoff", node_run_handoff)
    g.add_node("synthesize", node_synthesize_response)

    g.set_entry_point("update_memory")
    g.add_edge("update_memory", "route_intent")
    g.add_conditional_edges(
        "route_intent",
        _route_edge,
        {
            "greeting": "synthesize",
            "clarify": "synthesize",
            "size_advice": "synthesize",
            "design_advice": "synthesize",
            "filter": "synthesize",
            "product_detail": "product_detail",
            "vision": "vision",
            "catalog": "catalog",
            "follow_up_more": "catalog",
            "compare": "compare",
            "brand_rag": "brand_rag",
            "visualize": "visualize",
            "handoff": "handoff",
            "off_topic": "synthesize",
        },
    )
    g.add_conditional_edges(
        "vision",
        lambda st: "synthesize" if (st.get("room_analysis_result") or {}).get("status") == "error" else "catalog",
        {"synthesize": "synthesize", "catalog": "catalog"},
    )
    g.add_edge("catalog", "synthesize")
    g.add_edge("product_detail", "synthesize")
    g.add_edge("compare", "synthesize")
    g.add_edge("brand_rag", "synthesize")
    g.add_edge("visualize", "synthesize")
    g.add_edge("handoff", "synthesize")
    g.add_edge("synthesize", END)
    return g.compile()


_AGENT_GRAPH = None


def get_agent_graph():
    global _AGENT_GRAPH
    if _AGENT_GRAPH is None:
        _AGENT_GRAPH = build_agent_graph()
    return _AGENT_GRAPH


def run_consultant_turn(
    session_id: str,
    message: str,
    history: Optional[List[Any]] = None,
    image_base64: Optional[str] = None,
    selected_product_id: Optional[str] = None,
    feedback: Optional[Dict[str, Any]] = None,
    memory_consent: Optional[bool] = None,
    allow_llm_synthesis: bool = True,
) -> Dict[str, Any]:
    graph = get_agent_graph()
    out = graph.invoke(
        {
            "session_id": session_id,
            "message": message,
            "history": history or [],
            "image_base64": image_base64,
            "selected_product_id": selected_product_id,
            "feedback": feedback,
            "memory_consent": memory_consent,
            "allow_llm_synthesis": allow_llm_synthesis,
            "session_state": {},
            "intent": "",
            "show_more": False,
            "tools_used": [],
            "tool_statuses": {},
            "catalog_status": "not_run",
            "no_new_options": False,
            "room_analysis_result": None,
            "recommendations": [],
            "comparison": None,
            "selected_product_detail": None,
            "brand_excerpts": [],
            "sources": [],
            "handoff_action": None,
            "clarification_needed": False,
            "answer": "",
            "suggested_followups": [],
        }
    )

    sess = out.get("session_state") or {}
    ra = out.get("room_analysis_result") or sess.get("room_analysis")
    recs = out.get("recommendations", [])
    handoff = out.get("handoff_action")
    actions = (handoff or {}).get("actions", []) if isinstance(handoff, dict) else []
    msg_text = out.get("answer", "")
    room_summary = ra if (isinstance(ra, dict) and ra) else None

    return {
        # Clean separated contract (Issue 3)
        "message": msg_text,
        "products": recs,
        "actions": actions,
        "metadata": {
            "intent": out.get("intent", ""),
            "tools_used": out.get("tools_used", []),
            "tool_statuses": out.get("tool_statuses", {}),
            "catalog_status": out.get("catalog_status", "not_run"),
            "no_new_options": out.get("no_new_options", False),
            "comparison": out.get("comparison"),
            "room_analysis_summary": room_summary,
            "suggested_followups": out.get("suggested_followups", []),
            "clarification_needed": out.get("clarification_needed", False),
            "active_preferences": sess.get("preferences", {}),
            "previously_shown_product_ids": sess.get("previously_shown_product_ids", []),
            "sources": out.get("sources", []),
            "memory_consent": sess.get("memory_consent", False),
        },
        # Backward-compatible fields
        "answer": msg_text,
        "sources": out.get("sources", []),
        "intent": out.get("intent", ""),
        "tools_used": out.get("tools_used", []),
        "tool_statuses": out.get("tool_statuses", {}),
        "catalog_status": out.get("catalog_status", "not_run"),
        "no_new_options": out.get("no_new_options", False),
        "recommended_products": recs,
        "comparison": out.get("comparison"),
        "room_analysis_summary": room_summary,
        "suggested_followups": out.get("suggested_followups", []),
        "clarification_needed": out.get("clarification_needed", False),
        "active_preferences": sess.get("preferences", {}),
        "previously_shown_product_ids": sess.get("previously_shown_product_ids", []),
        "handoff_action": handoff,
        "memory_consent": sess.get("memory_consent", False),
    }


def build_graph():
    return get_agent_graph()
