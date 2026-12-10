import time
from collections import Counter
from typing import Any, Dict, List, Optional

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.catalog import configure_runtime_medusa, set_runtime_catalog_snapshot
from app.config import CORS_ORIGINS, PORT
from app.graph import get_agent_graph, run_consultant_turn
from app.memory import memory_store

load_dotenv()


def _rate_limit_key(request: Request) -> str:
    return request.headers.get("x-safina-session-id") or get_remote_address(request)


limiter = Limiter(key_func=_rate_limit_key)
app = FastAPI(title="Safina Carpets Agentic Rug Consultant", version="2.1.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

effective_origins = [o for o in CORS_ORIGINS if o != "*"]
use_wildcard = not effective_origins or "*" in CORS_ORIGINS

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if use_wildcard else effective_origins,
    allow_credentials=not use_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

get_agent_graph()

_TELEMETRY = {
    "total_requests": 0,
    "error_count": 0,
    "total_latency_ms": 0.0,
    "tool_counts": Counter(),
    "tool_failures": Counter(),
    "intent_counts": Counter(),
    "positive_feedback": 0,
    "negative_feedback": 0,
}


class ChatTurn(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    session_id: str
    message: str
    history: Optional[List[ChatTurn]] = []
    publishable_key: Optional[str] = None
    medusa_url: Optional[str] = None
    catalog_products: Optional[List[Dict[str, Any]]] = None
    image_base64: Optional[str] = None
    selected_product_id: Optional[str] = None
    feedback: Optional[Dict[str, Any]] = None
    memory_consent: Optional[bool] = None
    clear_room_context: Optional[bool] = False


class ChatResponse(BaseModel):
    # Clean separated schema
    message: str = ""
    products: List[Dict[str, Any]] = []
    actions: List[Dict[str, Any]] = []
    metadata: Dict[str, Any] = {}
    # Backward-compatible fields
    answer: str
    sources: List[Dict[str, str]] = []
    intent: str = ""
    tools_used: List[str] = []
    tool_statuses: Dict[str, str] = {}
    catalog_status: str = "not_run"
    no_new_options: bool = False
    recommended_products: List[Dict[str, Any]] = []
    comparison: Optional[Dict[str, Any]] = None
    room_analysis_summary: Optional[Dict[str, Any]] = None
    suggested_followups: List[str] = []
    clarification_needed: bool = False
    active_preferences: Dict[str, Any] = {}
    previously_shown_product_ids: List[str] = []
    handoff_action: Optional[Dict[str, Any]] = None
    memory_consent: bool = False
    latency_ms: float = 0.0


@app.get("/health")
def health():
    return {"status": "ok", "version": "2.1.0"}


@app.get("/eval/metrics")
def eval_metrics():
    total = _TELEMETRY["total_requests"]
    return {
        "total_requests": total,
        "error_count": _TELEMETRY["error_count"],
        "avg_latency_ms": round(_TELEMETRY["total_latency_ms"] / max(1, total), 1),
        "tool_counts": dict(_TELEMETRY["tool_counts"]),
        "tool_failures": dict(_TELEMETRY["tool_failures"]),
        "intent_counts": dict(_TELEMETRY["intent_counts"]),
        "positive_feedback": _TELEMETRY["positive_feedback"],
        "negative_feedback": _TELEMETRY["negative_feedback"],
    }


@app.get("/memory/{session_id}")
def get_session_memory(session_id: str):
    state = memory_store.get(session_id)
    return {
        "session_id": session_id,
        "memory_consent": state.get("memory_consent", False),
        "preferences": state.get("preferences", {}),
        "has_room_analysis": bool(state.get("room_analysis")),
        "rejected_count": len(state.get("rejected_product_ids") or []),
        "shopping_intent": state.get("shopping_intent", ""),
        "shopping_objective": state.get("shopping_objective", ""),
    }


@app.delete("/memory/{session_id}")
def delete_session_memory(session_id: str):
    memory_store.clear_session(session_id)
    return {"cleared": True, "session_id": session_id}


@app.post("/chat", response_model=ChatResponse)
@limiter.limit("30/minute")
def chat(request: Request, req: ChatRequest):
    t0 = time.perf_counter()
    _TELEMETRY["total_requests"] += 1

    header_key = request.headers.get("x-publishable-api-key")
    configure_runtime_medusa(
        publishable_key=req.publishable_key or header_key,
        medusa_url=req.medusa_url,
    )
    if req.catalog_products:
        set_runtime_catalog_snapshot(req.catalog_products)

    if req.clear_room_context:
        st = memory_store.get(req.session_id)
        st["room_analysis"] = None
        memory_store.save(req.session_id, st)

    if req.feedback:
        if req.feedback.get("reject_product_id") or req.feedback.get("disliked_colors"):
            _TELEMETRY["negative_feedback"] += 1
        elif req.feedback.get("liked_product_id"):
            _TELEMETRY["positive_feedback"] += 1

    lc_history = []
    for t in (req.history or []):
        if t.role == "user":
            lc_history.append(HumanMessage(content=t.content))
        else:
            lc_history.append(AIMessage(content=t.content))

    try:
        result = run_consultant_turn(
            session_id=req.session_id,
            message=req.message,
            history=lc_history,
            image_base64=req.image_base64,
            selected_product_id=req.selected_product_id,
            feedback=req.feedback,
            memory_consent=req.memory_consent,
            allow_llm_synthesis=True,
        )
        dt_ms = round((time.perf_counter() - t0) * 1000, 1)
        _TELEMETRY["total_latency_ms"] += dt_ms
        _TELEMETRY["intent_counts"][result.get("intent", "unknown")] += 1
        for tool_name in result.get("tools_used", []):
            _TELEMETRY["tool_counts"][tool_name] += 1
        for tool_name, t_status in (result.get("tool_statuses") or {}).items():
            if t_status in {"error", "unavailable"}:
                _TELEMETRY["tool_failures"][tool_name] += 1

        return ChatResponse(**result, latency_ms=dt_ms)
    except Exception as exc:
        _TELEMETRY["error_count"] += 1
        dt_ms = round((time.perf_counter() - t0) * 1000, 1)
        print(f"[Chatbot] Consultant error: {exc}")
        fallback_msg = (
            "Thank you for reaching out to Safina Carpets! Our AI rug consultant is momentarily busy. "
            "You can explore our collection at /catalog, customise colours in /rug-studio, or book a private consultation at /appointment."
        )
        return ChatResponse(
            message=fallback_msg,
            answer=fallback_msg,
            products=[],
            actions=[],
            metadata={"status": "fallback"},
            sources=[],
            latency_ms=dt_ms,
        )


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
