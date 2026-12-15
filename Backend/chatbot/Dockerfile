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
RUN python -c "from langchain_huggingface import HuggingFaceEmbeddings; HuggingFaceEmbeddings(model_name='BAAI/bge-small-en-v1.5')"

COPY . .

RUN useradd -m -u 1001 appuser && \
    mkdir -p /app/vectordb /app/.cache/huggingface && \
    chown -R appuser:appuser /app

USER appuser

EXPOSE 8001
ENV PORT=8001

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD curl -f http://localhost:8001/health || exit 1

CMD ["sh", "-c", "if [ ! -f /app/vectordb/chroma.sqlite3 ] && [ -d /app/data ]; then python -m app.ingest || true; fi && exec uvicorn app.main:app --host 0.0.0.0 --port 8001"]
