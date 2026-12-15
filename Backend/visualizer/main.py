import hmac
import os
import re
import time
import uuid
import logging
import threading
from collections import defaultdict
from io import BytesIO
from fastapi import FastAPI, File, Form, UploadFile, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from google import genai
from PIL import Image, ImageOps, UnidentifiedImageError

from prompts import SYSTEM_PROMPT, build_user_prompt
from room_analyzer import analyze_room_image

# Load env vars without overriding container environment
load_dotenv()

logger = logging.getLogger("safina-visualizer")

APP_ENV = os.getenv("APP_ENV", os.getenv("NODE_ENV", "development")).strip().lower()
INTERNAL_API_SECRET = os.getenv("INTERNAL_API_SECRET", "").strip()
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
GENERATED_IMAGE_TTL_SECONDS = int(os.getenv("GENERATED_IMAGE_TTL_SECONDS", "86400"))  # 24h
MAX_GENERATED_FILES = int(os.getenv("MAX_GENERATED_FILES", "400"))
CLEANUP_INTERVAL_SECONDS = 600  # 10m
_last_cleanup_ts = 0.0
_cleanup_lock = threading.Lock()

# Guard against decompression bombs
Image.MAX_IMAGE_PIXELS = 40_000_000

# In-memory sliding-window rate limiter per IP
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)


def _client_ip(request: Request) -> str:
    if os.getenv("TRUST_PROXY", "false").lower() == "true":
        xff = request.headers.get("x-forwarded-for", "")
        if xff:
            return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _is_trusted_internal(request: Request) -> bool:
    if not INTERNAL_API_SECRET:
        return False
    provided = (request.headers.get("x-internal-api-key") or "").strip()
    return bool(provided) and hmac.compare_digest(provided, INTERNAL_API_SECRET)


def _check_rate_limit(request: Request, bucket_prefix: str, max_requests: int, window_sec: int = 60) -> bool:
    now = time.time()
    cutoff = now - window_sec
    key = f"{bucket_prefix}:{_client_ip(request)}"
    with _RATE_LOCK:
        recent = [ts for ts in _RATE_BUCKETS[key] if ts > cutoff]
        if len(recent) >= max_requests:
            _RATE_BUCKETS[key] = recent
            return False
        recent.append(now)
        _RATE_BUCKETS[key] = recent
        if len(_RATE_BUCKETS) > 5000:
            for k in list(_RATE_BUCKETS.keys()):
                if all(ts <= cutoff for ts in _RATE_BUCKETS[k]):
                    del _RATE_BUCKETS[k]
    return True


def get_genai_client():
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise ValueError("Google API key not found. Set it in .env file.")
    return genai.Client(api_key=api_key)


# FastAPI app
app = FastAPI(
    title="Safina Carpets Rug Placement API",
    description="Place rugs realistically in room images using Gemini",
    version="1.1",
)

allowed_origins: list[str] = []
if APP_ENV != "production":
    allowed_origins.extend([
        "http://localhost:8090",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ])

for env_key in ("FRONTEND_URL", "CORS_ORIGINS"):
    raw_val = os.getenv(env_key, "")
    for origin in raw_val.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned != "*" and cleaned not in allowed_origins:
            allowed_origins.append(cleaned)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=bool(allowed_origins),
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "x-internal-api-key"],
)

OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "generated_images")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Serve generated images statically
app.mount("/images", StaticFiles(directory=OUTPUT_DIR), name="images")


def cleanup_old_generated_images() -> None:
    """Remove generated files older than TTL and cap total file count (throttled)."""
    global _last_cleanup_ts
    now = time.time()
    with _cleanup_lock:
        if now - _last_cleanup_ts < CLEANUP_INTERVAL_SECONDS:
            return
        _last_cleanup_ts = now
    cutoff = now - GENERATED_IMAGE_TTL_SECONDS
    try:
        entries: list[tuple[float, str]] = []
        for name in os.listdir(OUTPUT_DIR):
            fpath = os.path.join(OUTPUT_DIR, name)
            if os.path.isfile(fpath):
                mtime = os.path.getmtime(fpath)
                if mtime < cutoff:
                    try:
                        os.remove(fpath)
                    except OSError:
                        pass
                else:
                    entries.append((mtime, fpath))
        if len(entries) > MAX_GENERATED_FILES:
            entries.sort(key=lambda x: x[0])
            for _, fpath in entries[: len(entries) - MAX_GENERATED_FILES]:
                try:
                    os.remove(fpath)
                except OSError:
                    pass
    except OSError:
        pass


async def read_validated_image_bytes(upload: UploadFile, label: str) -> bytes:
    """Read upload with size cap and verify it is a valid JPEG/PNG/WebP image."""
    content = await upload.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise ValueError(f"{label} is empty")
    if len(content) > MAX_UPLOAD_BYTES:
        raise OverflowError(f"{label} exceeds 15 MB upload limit")
    try:
        with Image.open(BytesIO(content)) as img:
            if img.format not in ALLOWED_IMAGE_FORMATS:
                raise ValueError(f"Unsupported {label} format: {img.format}. Use JPEG, PNG, or WebP.")
            img.verify()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise ValueError(f"Invalid {label}: {exc}") from exc
    return content


def build_public_image_url(filename: str) -> str:
    public_base = os.getenv("PUBLIC_VISUALIZER_URL", "").strip().rstrip("/")
    if public_base:
        return f"{public_base}/images/{filename}"
    return f"/images/{filename}"


@app.get("/")
def root():
    return {"message": "Safina Carpets Rug Visualizer API is running."}


@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "safina-visualizer"}


@app.post("/api/analyze-room")
async def analyze_room_endpoint(
    request: Request,
    room_image: UploadFile = File(...),
    inpaint_existing_rug: bool = Form(False),
):
    """
    AI Room Analysis endpoint for System A (Interactive Room Visualizer).
    """
    if INTERNAL_API_SECRET and APP_ENV == "production" and not _is_trusted_internal(request):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    if not _is_trusted_internal(request) and not _check_rate_limit(request, "analyze", max_requests=15, window_sec=60):
        return JSONResponse({"error": "Rate limit exceeded. Please try again shortly."}, status_code=429)

    cleanup_old_generated_images()
    try:
        content = await read_validated_image_bytes(room_image, "room_image")
        base_url = os.getenv("PUBLIC_VISUALIZER_URL", "").strip() or "/"
        analysis = await run_in_threadpool(
            analyze_room_image, content, base_url, inpaint_existing_rug
        )
        return JSONResponse(analysis)
    except OverflowError as e:
        return JSONResponse({"error": str(e)}, status_code=413)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except Exception:
        logger.exception("Error in /api/analyze-room")
        return JSONResponse({"error": "Room analysis failed"}, status_code=500)


def _generate_placed_rug_sync(
    room_bytes: bytes,
    rug_bytes: bytes,
    rug_width_ft: float | None,
    rug_length_ft: float | None,
    alignment_hint: str | None,
    safety_style: str | None,
) -> str | None:
    with Image.open(BytesIO(room_bytes)) as rm:
        room = ImageOps.exif_transpose(rm).convert("RGB")
        room.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    with Image.open(BytesIO(rug_bytes)) as rg:
        rug = ImageOps.exif_transpose(rg).convert("RGB")
        rug.thumbnail((1600, 1600), Image.Resampling.LANCZOS)

    user_prompt = build_user_prompt(
        rug_w_ft=rug_width_ft,
        rug_l_ft=rug_length_ft,
        alignment_hint=alignment_hint,
        safety_style=safety_style,
    )

    client = get_genai_client()
    response = client.models.generate_content(
        model="gemini-3.1-flash-image",
        contents=[SYSTEM_PROMPT, user_prompt, rug, room],
    )

    if hasattr(response, "parts") and response.parts:
        parts = response.parts
    elif hasattr(response, "candidates") and response.candidates:
        parts = response.candidates[0].content.parts
    else:
        return None

    for part in parts:
        if part.inline_data is not None:
            if hasattr(part, "as_image"):
                gen_img = part.as_image()
            else:
                gen_img = Image.open(BytesIO(part.inline_data.data))

            filename = f"output_{uuid.uuid4().hex}.png"
            filepath = os.path.join(OUTPUT_DIR, filename)
            gen_img.save(filepath)
            return filename
    return None


@app.post("/place-rug/")
async def place_rug(
    request: Request,
    room_image: UploadFile = File(...),
    rug_image: UploadFile = File(...),
    rug_width_ft: float | None = Form(None),
    rug_length_ft: float | None = Form(None),
    alignment_hint: str | None = Form(None),
    safety_style: str | None = Form(None),
):
    if INTERNAL_API_SECRET and APP_ENV == "production" and not _is_trusted_internal(request):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    if not _is_trusted_internal(request) and not _check_rate_limit(request, "place", max_requests=10, window_sec=60):
        return JSONResponse({"error": "Rate limit exceeded. Please try again shortly."}, status_code=429)

    cleanup_old_generated_images()
    try:
        room_bytes = await read_validated_image_bytes(room_image, "room_image")
        rug_bytes = await read_validated_image_bytes(rug_image, "rug_image")

        filename = await run_in_threadpool(
            _generate_placed_rug_sync,
            room_bytes,
            rug_bytes,
            rug_width_ft,
            rug_length_ft,
            alignment_hint,
            safety_style,
        )
        if not filename:
            return JSONResponse({"error": "No image generated"}, status_code=500)
        return JSONResponse({"image_url": build_public_image_url(filename)})

    except OverflowError as e:
        return JSONResponse({"error": str(e)}, status_code=413)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except Exception:
        logger.exception("Error in /place-rug/")
        return JSONResponse({"error": "Failed to generate rug placement image"}, status_code=500)
