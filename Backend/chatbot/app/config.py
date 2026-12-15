import json
import os
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "openai/gpt-oss-20b").strip()
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5").strip()
CHROMA_DIR = os.getenv("CHROMA_DIR", "./vectordb").strip()

CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "900"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "150"))

HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8001"))

CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
APP_ENV = os.getenv("APP_ENV", os.getenv("NODE_ENV", "development")).strip().lower()
INTERNAL_API_SECRET = os.getenv("INTERNAL_API_SECRET", "").strip()

MEDUSA_BACKEND_URL = os.getenv("MEDUSA_BACKEND_URL", "http://127.0.0.1:9000").strip().rstrip("/")
MEDUSA_PUBLISHABLE_KEY = os.getenv(
    "MEDUSA_PUBLISHABLE_KEY",
    os.getenv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", ""),
).strip()
VISUALIZER_API_URL = os.getenv("VISUALIZER_API_URL", "").strip().rstrip("/")
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "").strip()

CATALOG_CACHE_TTL_SECONDS = int(os.getenv("CATALOG_CACHE_TTL_SECONDS", "120"))
SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", "7200"))

DEFAULT_SCORING_WEIGHTS = {
    "color": 0.20,
    "style": 0.20,
    "pattern": 0.15,
    "size": 0.15,
    "material": 0.10,
    "budget": 0.10,
    "preference": 0.10,
}

try:
    _custom_weights = json.loads(os.getenv("SCORING_WEIGHTS_JSON", "{}"))
    SCORING_WEIGHTS = {**DEFAULT_SCORING_WEIGHTS, **{k: float(v) for k, v in _custom_weights.items() if k in DEFAULT_SCORING_WEIGHTS}}
except Exception:
    SCORING_WEIGHTS = dict(DEFAULT_SCORING_WEIGHTS)

if not GROQ_API_KEY:
    print("[Chatbot] Warning: GROQ_API_KEY is not set. Falling back to deterministic consultant synthesis when needed.")
