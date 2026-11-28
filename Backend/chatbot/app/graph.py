import re
from typing import TypedDict, List, Dict, Any
from langgraph.graph import StateGraph, END
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from app.vector import as_retriever
from app.prompts import SYSTEM_PROMPT, CONDENSE_QUESTION_PROMPT, ANSWER_PROMPT
from app.config import GROQ_API_KEY, LLM_MODEL

# ---- State ----
class ChatState(TypedDict):
    session_id: str
    history: List[Any]
    question: str
    context_docs: List[Any]
    answer: str
    sources: List[Dict[str, str]]

# ---- Services ----
llm = ChatGroq(
    groq_api_key=GROQ_API_KEY,
    model_name=LLM_MODEL,
    temperature=0.3,
    max_tokens=900,
)

retriever = as_retriever(k=4)

_GREETING_RE = re.compile(
    r"^(hi+|hello+|hey+|helo+|hola|namaste|salam|good\s*(morning|afternoon|evening)|howdy)[\s!.,?]*$",
    re.IGNORECASE,
)

# ---- Nodes ----
def condense_question(state: ChatState):
    latest_user = ""
    for m in reversed(state["history"]):
        if isinstance(m, HumanMessage):
            latest_user = m.content.strip()
            break

    # Skip extra LLM call for simple greetings or single-turn short queries
    if _GREETING_RE.match(latest_user) or len(state["history"]) <= 1:
        return {"question": latest_user}

    condense = llm.invoke([
        SystemMessage(content=CONDENSE_QUESTION_PROMPT),
        HumanMessage(
            content=f"History: {[{'role': 'user' if isinstance(x, HumanMessage) else 'assistant', 'content': x.content[:200]} for x in state['history']][-6:]}\n\nLatest: {latest_user}"
        ),
    ])
    return {"question": condense.content.strip() or latest_user}


def retrieve(state: ChatState):
    if _GREETING_RE.match(state["question"]):
        return {"context_docs": [], "sources": []}

    docs = retriever.invoke(state["question"])
    sources = []
    for d in docs[:3]:
        fname = d.metadata.get("source", "unknown").split("/")[-1]
        page = d.metadata.get("page", None)
        sources.append({"file": fname, "page": str(page) if page is not None else "n/a"})
    return {"context_docs": docs, "sources": sources}


def answer(state: ChatState):
    if _GREETING_RE.match(state["question"]):
        return {
            "answer": (
                "Welcome to Safina Carpets! I'm your personal rug concierge. "
                "I can help you choose the ideal rug size and material, explore our hand-knotted heritage weaves, "
                "customise colours in Safina Rug Studio, or book a private consultation. How may I assist you today?"
            )
        }

    ctx = "\n\n".join([f"[{i+1}] {d.page_content}" for i, d in enumerate(state["context_docs"])])
    prompt = ANSWER_PROMPT.format(context=ctx or "No specific document excerpt matched.", question=state["question"])
    resp = llm.invoke([
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=prompt),
    ])
    return {"answer": resp.content}


def build_graph():
    g = StateGraph(ChatState)
    g.add_node("condense_question", condense_question)
    g.add_node("retrieve", retrieve)
    g.add_node("answer", answer)

    g.set_entry_point("condense_question")
    g.add_edge("condense_question", "retrieve")
    g.add_edge("retrieve", "answer")
    g.add_edge("answer", END)
    return g.compile()
