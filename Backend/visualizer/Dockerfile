FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && pip install --no-cache-dir -r requirements.txt \
    && apt-get purge -y --auto-remove build-essential \
    && rm -rf /var/lib/apt/lists/*

ENV HF_HOME=/app/.cache/huggingface

# Pre-download and cache primary + fallback segmentation models for fast startup
RUN python -c "from transformers import OneFormerProcessor, OneFormerForUniversalSegmentation, SamProcessor, SamModel, SegformerImageProcessor, SegformerForSemanticSegmentation; \
OneFormerProcessor.from_pretrained('shi-labs/oneformer_ade20k_swin_large'); OneFormerForUniversalSegmentation.from_pretrained('shi-labs/oneformer_ade20k_swin_large'); \
SamProcessor.from_pretrained('facebook/sam-vit-base'); SamModel.from_pretrained('facebook/sam-vit-base'); \
SegformerImageProcessor.from_pretrained('nvidia/segformer-b0-finetuned-ade-512-512'); SegformerForSemanticSegmentation.from_pretrained('nvidia/segformer-b0-finetuned-ade-512-512')" || true

COPY . .

RUN useradd -m -u 1001 appuser && \
    mkdir -p generated_images /app/.cache/huggingface && \
    chown -R appuser:appuser /app

USER appuser

EXPOSE 8000
ENV PORT=8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD curl -f http://localhost:8000/health || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
