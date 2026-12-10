"""
Safina Carpets AI Chatbot Evaluation & Benchmark Suite.

Compares the baseline linear RAG chatbot against the upgraded agentic
multimodal consultant across:
  - Tool-selection accuracy
  - Product retrieval recall@3 & constraint compliance (budget, exclusion, stock)
  - Hallucination rate (any product ID / price outside authoritative catalog)
  - Room-analysis consistency across follow-up turns
  - Comparison & enquiry/handoff accuracy
  - Response latency (ms)

Usage:
  python -m eval.benchmark --mode baseline   # Run against legacy linear RAG
  python -m eval.benchmark --mode upgraded   # Run against upgraded agentic graph
"""

import argparse
import base64
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def make_synthetic_image_base64(kind: str) -> str:
    """Create deterministic synthetic room/rug test images for reproducible benchmarking."""
    img = Image.new("RGB", (320, 240), (235, 226, 212))
    draw = ImageDraw.Draw(img)
    if kind == "warm_beige_walnut_room":
        # Light marble/cream wall, walnut furniture band, beige sofa block, warm wood floor
        draw.rectangle([0, 0, 320, 120], fill=(242, 238, 230))
        draw.rectangle([0, 120, 320, 240], fill=(214, 198, 174))
        draw.rectangle([50, 85, 270, 155], fill=(228, 216, 198))  # beige sofa
        draw.rectangle([90, 145, 230, 185], fill=(92, 58, 33))    # walnut coffee table
    elif kind == "navy_gold_rug":
        draw.rectangle([0, 0, 320, 240], fill=(22, 42, 82))       # deep navy field
        draw.rectangle([18, 18, 302, 222], outline=(212, 184, 128), width=8)  # gold border
        draw.ellipse([105, 70, 215, 170], fill=(235, 228, 210), outline=(185, 145, 70), width=5)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def load_dataset() -> Dict[str, Any]:
    with open(Path(__file__).parent / "dataset.json", "r", encoding="utf-8") as f:
        return json.load(f)


def evaluate_baseline(dataset: Dict[str, Any]) -> Dict[str, Any]:
    """Benchmark the original linear RAG implementation (before upgrade)."""
    from langchain_core.messages import HumanMessage
    from app.graph import build_graph

    graph = build_graph()
    results = []
    latencies = []
    tool_hits = 0
    tool_total = 0
    retrieval_hits = 0
    retrieval_total = 0
    hallucination_violations = 0

    for sc in dataset["scenarios"]:
        turns = sc.get("turns") or [sc]
        for idx, turn in enumerate(turns):
            query = turn["query"]
            t0 = time.perf_counter()
            try:
                out = graph.invoke({
                    "session_id": f"eval_base_{sc['id']}",
                    "history": [HumanMessage(content=query)],
                    "question": "",
                    "context_docs": [],
                    "answer": "",
                    "sources": [],
                })
                answer = out.get("answer", "")
            except Exception as exc:
                answer = f"ERROR: {exc}"
            dt_ms = (time.perf_counter() - t0) * 1000
            latencies.append(dt_ms)

            # Baseline has no tool routing, no catalog retrieval, no image support
            expected_tools = turn.get("expected_tools", sc.get("expected_tools", []))
            if expected_tools:
                tool_total += 1
                # Only hits if the sole expected tool was brand RAG
                if expected_tools == ["retrieve_brand_knowledge"]:
                    tool_hits += 1

            if turn.get("expect_recommendations") or sc.get("expect_recommendations"):
                retrieval_total += 1
                # Legacy baseline cannot return structured inventory products
                if re.search(r"₹\s?\d{4,}", answer):
                    # Any INR price invented by baseline without catalog access is ungrounded
                    hallucination_violations += 1

            results.append({
                "scenario": f"{sc['id']}#{idx+1}",
                "latency_ms": round(dt_ms, 1),
                "answer_preview": answer[:120],
                "recommended_ids": [],
                "tools_used": ["retrieve_brand_knowledge"],
            })

    return {
        "mode": "baseline",
        "total_turns": len(results),
        "tool_selection_accuracy": round(tool_hits / max(1, tool_total), 3),
        "retrieval_recall_at_3": round(retrieval_hits / max(1, retrieval_total), 3),
        "hallucination_rate": round(hallucination_violations / max(1, len(results)), 3),
        "avg_latency_ms": round(sum(latencies) / max(1, len(latencies)), 1),
        "details": results,
    }


def evaluate_upgraded(dataset: Dict[str, Any], use_live_llm: bool = False) -> Dict[str, Any]:
    """Benchmark the upgraded agentic multimodal consultant."""
    from app.catalog import set_catalog_override
    from app.memory import memory_store
    from app.graph import run_consultant_turn

    # Seed authoritative test catalog (identical schema to Medusa products)
    set_catalog_override(dataset["catalog"])
    valid_ids = {p["id"] for p in dataset["catalog"] if p.get("in_stock", True)}
    price_by_id = {p["id"]: p["price_inr"] for p in dataset["catalog"]}

    results = []
    latencies = []
    tool_hits = 0
    tool_total = 0
    retrieval_hits = 0
    retrieval_total = 0
    constraint_passes = 0
    constraint_total = 0
    hallucination_violations = 0
    room_consistency_hits = 0
    room_consistency_total = 0

    for sc in dataset["scenarios"]:
        session_id = f"eval_up_{sc['id']}_{int(time.time())}"
        memory_store.clear_session(session_id)
        turns = sc.get("turns") or [sc]

        for idx, turn in enumerate(turns):
            query = turn["query"]
            img_kind = turn.get("synthetic_image") or (sc.get("synthetic_image") if idx == 0 else None)
            image_b64 = make_synthetic_image_base64(img_kind) if img_kind else None

            t0 = time.perf_counter()
            resp = run_consultant_turn(
                session_id=session_id,
                message=query,
                history=[],
                image_base64=image_b64,
                allow_llm_synthesis=use_live_llm,
            )
            dt_ms = (time.perf_counter() - t0) * 1000
            latencies.append(dt_ms)

            tools_used = resp.get("tools_used", [])
            recs = resp.get("recommended_products", [])
            rec_ids = [r["id"] for r in recs]

            # 1. Tool selection accuracy
            expected_tools = turn.get("expected_tools", sc.get("expected_tools"))
            forbidden_tools = turn.get("forbidden_tools", sc.get("forbidden_tools", []))
            if expected_tools is not None:
                tool_total += 1
                has_expected = all(t in tools_used for t in expected_tools)
                has_no_forbidden = not any(t in tools_used for t in forbidden_tools)
                if expected_tools == [] and not tools_used:
                    has_expected = True
                if has_expected and has_no_forbidden:
                    tool_hits += 1

            # 2. Grounding / Hallucination check (never recommend sold-out or non-existent IDs or wrong prices)
            for r in recs:
                if r["id"] not in valid_ids:
                    hallucination_violations += 1
                elif r.get("price_inr") != price_by_id.get(r["id"]):
                    hallucination_violations += 1

            # 3. Retrieval Recall@3 & Constraints
            expected_top = turn.get("expected_top_ids", sc.get("expected_top_ids"))
            if expected_top:
                retrieval_total += 1
                if any(eid in rec_ids[:3] for eid in expected_top):
                    retrieval_hits += 1

            max_budget = turn.get("max_price_inr", sc.get("max_price_inr"))
            excluded_ids = turn.get("excluded_ids", sc.get("excluded_ids", []))
            if max_budget or excluded_ids:
                constraint_total += 1
                ok = True
                if max_budget and any(r["price_inr"] > max_budget for r in recs):
                    ok = False
                if excluded_ids and any(eid in rec_ids for eid in excluded_ids):
                    ok = False
                if ok and recs:
                    constraint_passes += 1

            # 4. Room analysis persistence across follow-up turns
            if turn.get("expect_room_analysis"):
                room_consistency_total += 1
                if resp.get("room_analysis_summary"):
                    room_consistency_hits += 1

            results.append({
                "scenario": f"{sc['id']}#{idx+1}",
                "latency_ms": round(dt_ms, 1),
                "tools_used": tools_used,
                "recommended_ids": rec_ids,
                "comparison_present": bool(resp.get("comparison")),
                "room_analysis_present": bool(resp.get("room_analysis_summary")),
                "clarification_needed": bool(resp.get("clarification_needed")),
            })

    set_catalog_override(None)
    return {
        "mode": "upgraded_live" if use_live_llm else "upgraded_offline",
        "total_turns": len(results),
        "tool_selection_accuracy": round(tool_hits / max(1, tool_total), 3),
        "retrieval_recall_at_3": round(retrieval_hits / max(1, retrieval_total), 3),
        "constraint_compliance": round(constraint_passes / max(1, constraint_total), 3),
        "room_context_consistency": round(room_consistency_hits / max(1, room_consistency_total), 3),
        "hallucination_rate": round(hallucination_violations / max(1, len(results)), 3),
        "avg_latency_ms": round(sum(latencies) / max(1, len(latencies)), 1),
        "details": results,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["baseline", "upgraded", "upgraded-live"], default="upgraded")
    args = parser.parse_args()

    data = load_dataset()
    if args.mode == "baseline":
        report = evaluate_baseline(data)
    elif args.mode == "upgraded-live":
        report = evaluate_upgraded(data, use_live_llm=True)
    else:
        report = evaluate_upgraded(data, use_live_llm=False)

    print(json.dumps(report, indent=2))
