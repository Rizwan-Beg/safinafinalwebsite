import hmac
import threading
import time
from collections import Counter
from typing import Any, Dict, List, Optional

import uvicorn
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.catalog import configure_runtime_medusa, set_runtime_catalog_snapshot
from app.config import APP_ENV, CORS_ORIGINS, INTERNAL_API_SECRET, PORT
from app.graph import get_agent_graph, run_consultant_turn
from app.memory import memory_store

load_dotenv()


def _is_trusted_internal_request(request: Request) -> bool:
    if not INTERNAL_API_SECRET:
        return False
    provided = (request.headers.get("x-internal-api-key") or "").strip()
    if not provided:
        return False
    return hmac.compare_digest(provided, INTERNAL_API_SECRET)


def _require_internal_auth(
    request: Request,
    x_internal_api_key: Optional[str] = Header(default=None),
) -> None:
    if INTERNAL_API_SECRET:
        if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key.strip(), INTERNAL_API_SECRET):
            raise HTTPException(status_code=401, detail="Unauthorized internal request")
    elif APP_ENV == "production":
        raise HTTPException(status_code=503, detail="Internal authentication secret not configured")


def _rate_limit_key(request: Request) -> str:
    # Trusted Medusa backend proxy enforces per-user rate limits; key trusted internal calls by session_id
    if _is_trusted_internal_request(request):
        sid = request.headers.get("x-safina-session-id")
        if sid:
            return f"internal:{sid[:128]}"
    # Never let unauthenticated callers bypass rate limits via spoofable headers
    return get_remote_address(request)


limiter = Limiter(key_func=_rate_limit_key)
app = FastAPI(title="Safina Carpets Agentic Rug Consultant", version="2.1.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

effective_origins = [o for o in CORS_ORIGINS if o != "*"]
if not effective_origins and "*" not in CORS_ORIGINS and APP_ENV != "production":
    effective_origins = ["http://localhost:3000", "http://localhost:9000"]
use_wildcard = "*" in CORS_ORIGINS and APP_ENV != "production"

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if use_wildcard else effective_origins,
    allow_credentials=not use_wildcard and bool(effective_origins),
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "x-publishable-api-key", "x-safina-session-id", "x-internal-api-key"],
)

get_agent_graph()

_TELEMETRY_LOCK = threading.Lock()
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
    role: str = Field(max_length=20)
    content: str = Field(max_length=2000)


class ChatRequest(BaseModel):
    session_id: str = Field(min_length=4, max_length=128)
    message: str = Field(default="", max_length=2000)
    history: Optional[List[ChatTurn]] = Field(default_factory=list, max_length=20)
    publishable_key: Optional[str] = Field(default=None, max_length=256)
    medusa_url: Optional[str] = Field(default=None, max_length=256)
    catalog_products: Optional[List[Dict[str, Any]]] = Field(default=None, max_length=500)
    image_base64: Optional[str] = Field(default=None, max_length=14_000_000)
    selected_product_id: Optional[str] = Field(default=None, max_length=128)
    feedback: Optional[Dict[str, Any]] = None
    memory_consent: Optional[bool] = None
    clear_room_context: Optional[bool] = False


class ChatResponse(BaseModel):
    message: str = ""
    products: List[Dict[str, Any]] = []
    actions: List[Dict[str, Any]] = []
    metadata: Dict[str, Any] = {}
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


@app.get("/eval/metrics", dependencies=[Depends(_require_internal_auth)])
def eval_metrics():
    with _TELEMETRY_LOCK:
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


@app.get("/memory/{session_id}", dependencies=[Depends(_require_internal_auth)])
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


@app.delete("/memory/{session_id}", dependencies=[Depends(_require_internal_auth)])
def delete_session_memory(session_id: str):
    memory_store.clear_session(session_id)
    return {"cleared": True, "session_id": session_id}


@app.post("/chat", response_model=ChatResponse)
@limiter.limit("30/minute")
def chat(request: Request, req: ChatRequest):
    t0 = time.perf_counter()
    with _TELEMETRY_LOCK:
        _TELEMETRY["total_requests"] += 1

    trusted_internal = _is_trusted_internal_request(request) or not INTERNAL_API_SECRET
    if INTERNAL_API_SECRET and not trusted_internal and APP_ENV == "production":
        raise HTTPException(status_code=401, detail="Unauthorized")

    # Only allow runtime URL / catalog snapshot overrides from authenticated internal Medusa calls
    if trusted_internal:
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
        with _TELEMETRY_LOCK:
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
        with _TELEMETRY_LOCK:
            _TELEMETRY["total_latency_ms"] += dt_ms
            _TELEMETRY["intent_counts"][result.get("intent", "unknown")] += 1
            for tool_name in result.get("tools_used", []):
                _TELEMETRY["tool_counts"][tool_name] += 1
            for tool_name, t_status in (result.get("tool_statuses") or {}).items():
                if t_status in {"error", "unavailable"}:
                    _TELEMETRY["tool_failures"][tool_name] += 1

        return ChatResponse(**result, latency_ms=dt_ms)
    except Exception as exc:
        with _TELEMETRY_LOCK:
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
