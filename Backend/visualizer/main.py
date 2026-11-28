import os
import uuid
from fastapi import FastAPI, File, Form, UploadFile, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from google import genai
from google.genai import types
from PIL import Image
from io import BytesIO

from prompts import SYSTEM_PROMPT, build_user_prompt

# Load env vars
load_dotenv()

def get_genai_client():
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise ValueError("Google API key not found. Set it in .env file.")
    return genai.Client(api_key=api_key)

# FastAPI app
app = FastAPI(
    title="Safina Carpets Rug Placement API",
    description="Place rugs realistically in room images using Gemini",
    version="1.1"
)

import os

# Define allowed origins
allowed_origins = [
    "http://localhost:8090", 
    "http://localhost:3000",
    "http://127.0.0.1:3000"
]

# Add Vercel domain from environment variables if it exists
frontend_url = os.getenv("FRONTEND_URL")
if frontend_url:
    allowed_origins.append(frontend_url)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,  # Dynamic Frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "generated_images")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Serve generated images statically
app.mount("/images", StaticFiles(directory=OUTPUT_DIR), name="images")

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
    inpaint_existing_rug: bool = Form(False)
):
    """
    AI Room Analysis endpoint for System A (Interactive Room Visualizer).
    Performs semantic segmentation, floor horizon detection, furniture occlusion
    mask generation, and intelligent anchor placement.
    """
    try:
        import importlib
        import room_analyzer
        importlib.reload(room_analyzer)
        from room_analyzer import analyze_room_image
        content = await room_image.read()
        analysis = analyze_room_image(content, str(request.base_url), inpaint_existing_rug=inpaint_existing_rug)
        return JSONResponse(analysis)
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse({"error": str(e)}, status_code=500)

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
    try:
        # Open uploaded images
        room = Image.open(room_image.file)
        rug = Image.open(rug_image.file)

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

                return JSONResponse({"image_url": f"{request.base_url}images/{filename}"})

        return JSONResponse({"error": "No image generated"}, status_code=500)

    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)
