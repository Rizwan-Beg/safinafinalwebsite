import os
import time
import uuid
import logging
from io import BytesIO
from fastapi import FastAPI, File, Form, UploadFile, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from google import genai
from PIL import Image, UnidentifiedImageError

from prompts import SYSTEM_PROMPT, build_user_prompt
from room_analyzer import analyze_room_image

# Load env vars without overriding container environment
load_dotenv()

logger = logging.getLogger("safina-visualizer")

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
GENERATED_IMAGE_TTL_SECONDS = int(os.getenv("GENERATED_IMAGE_TTL_SECONDS", "86400"))  # 24h
CLEANUP_INTERVAL_SECONDS = 1800  # 30m
_last_cleanup_ts = 0.0

# Guard against decompression bombs
Image.MAX_IMAGE_PIXELS = 40_000_000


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

# Define allowed origins from env + local dev defaults
allowed_origins = [
    "http://localhost:8090",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

for env_key in ("FRONTEND_URL", "CORS_ORIGINS"):
    raw_val = os.getenv(env_key, "")
    for origin in raw_val.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in allowed_origins:
            allowed_origins.append(cleaned)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "generated_images")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Serve generated images statically
app.mount("/images", StaticFiles(directory=OUTPUT_DIR), name="images")


def cleanup_old_generated_images() -> None:
    """Remove generated files older than GENERATED_IMAGE_TTL_SECONDS (throttled)."""
    global _last_cleanup_ts
    now = time.time()
    if now - _last_cleanup_ts < CLEANUP_INTERVAL_SECONDS:
        return
    _last_cleanup_ts = now
    cutoff = now - GENERATED_IMAGE_TTL_SECONDS
    try:
        for name in os.listdir(OUTPUT_DIR):
            fpath = os.path.join(OUTPUT_DIR, name)
            if os.path.isfile(fpath) and os.path.getmtime(fpath) < cutoff:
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
    except (UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ValueError(f"Invalid {label}: {exc}") from exc
    return content


def build_public_image_url(request: Request, filename: str) -> str:
    public_base = os.getenv("PUBLIC_VISUALIZER_URL", "").strip().rstrip("/")
    if public_base:
        return f"{public_base}/images/{filename}"
    return f"{str(request.base_url).rstrip('/')}/images/{filename}"


@app.get("/")
def root():
    return {"message": "Safina Carpets Rug Visualizer API is running. Use POST /place-rug/ or POST /api/analyze-room."}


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
    Performs semantic segmentation, floor horizon detection, furniture occlusion
    mask generation, and intelligent anchor placement.
    """
    cleanup_old_generated_images()
    try:
        content = await read_validated_image_bytes(room_image, "room_image")
        base_url = os.getenv("PUBLIC_VISUALIZER_URL", "").strip() or str(request.base_url)
        analysis = analyze_room_image(content, base_url, inpaint_existing_rug=inpaint_existing_rug)
        return JSONResponse(analysis)
    except OverflowError as e:
        return JSONResponse({"error": str(e)}, status_code=413)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except Exception:
        logger.exception("Error in /api/analyze-room")
        return JSONResponse({"error": "Room analysis failed"}, status_code=500)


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
    cleanup_old_generated_images()
    try:
        room_bytes = await read_validated_image_bytes(room_image, "room_image")
        rug_bytes = await read_validated_image_bytes(rug_image, "rug_image")

        room = Image.open(BytesIO(room_bytes))
        rug = Image.open(BytesIO(rug_bytes))

        # Build dynamic user prompt
        user_prompt = build_user_prompt(
            rug_w_ft=rug_width_ft,
            rug_l_ft=rug_length_ft,
            alignment_hint=alignment_hint,
            safety_style=safety_style,
        )

        # Send request to Gemini using new SDK
        client = get_genai_client()
        response = client.models.generate_content(
            model="gemini-3.1-flash-image",
            contents=[SYSTEM_PROMPT, user_prompt, rug, room],
        )

        # Extract generated image
        if hasattr(response, "parts") and response.parts:
            parts = response.parts
        elif hasattr(response, "candidates") and response.candidates:
            parts = response.candidates[0].content.parts
        else:
            return JSONResponse({"error": "No response parts from model"}, status_code=500)

        for part in parts:
            if part.inline_data is not None:
                if hasattr(part, "as_image"):
                    gen_img = part.as_image()
                else:
                    gen_img = Image.open(BytesIO(part.inline_data.data))

                # Save unique file
                filename = f"output_{uuid.uuid4().hex}.png"
                filepath = os.path.join(OUTPUT_DIR, filename)
                gen_img.save(filepath)

                return JSONResponse({"image_url": build_public_image_url(request, filename)})

        return JSONResponse({"error": "No image generated"}, status_code=500)

    except OverflowError as e:
        return JSONResponse({"error": str(e)}, status_code=413)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except Exception:
        logger.exception("Error in /place-rug/")
        return JSONResponse({"error": "Failed to generate rug placement image"}, status_code=500)
