# Safina Carpets — One-Click Deployment & Setup Guide

This guide covers deploying the entire **Safina Carpets** platform with Docker Compose:

| Service | Container | Port | Purpose |
| :--- | :--- | :--- | :--- |
| **Next.js Storefront** | `safina-storefront` | `3000` | Customer storefront, Rug Studio, Room Visualizer UI, Chatbot widget |
| **MedusaJS Backend** | `safina-medusa-backend` | `9000` | Headless commerce API, Admin Dashboard (`/app`), Chatbot/Support API |
| **AI Room Visualizer** | `safina-visualizer` | `8000` | FastAPI + SegFormer + Gemini room floor segmentation & placement |
| **AI Concierge (Chatbot)** | `safina-chatbot` | `8001` | FastAPI + LangGraph + ChromaDB + Groq RAG assistant |
| **PostgreSQL 16** | `safina-postgres` | `5432` | Primary database (seeded on first boot from `safina.sql`) |
| **Redis 7** | `safina-redis` | `6379` | Medusa event bus & caching |

---

## 1. Prerequisites

- **Docker** & **Docker Compose v2** (`docker compose version`)
- API keys (can be added to `.env` before or after first boot):
  - `GROQ_API_KEY` — required for AI Chatbot responses ([Groq Console](https://console.groq.com))
  - `GOOGLE_API_KEY` — required for AI Room Visualizer ([Google AI Studio](https://aistudio.google.com))
  - Optional for payments/email/media: `RAZORPAY_*`, `BREVO_*`, `CLOUDINARY_*`

---

## 2. One-Click Startup

From the repository root:

```bash
# 1. Create your root environment file
cp .env.example .env

# 2. (Optional) Edit .env to add GROQ_API_KEY, GOOGLE_API_KEY, and production secrets
# nano .env

# 3. Build and start all 6 services
docker compose up -d --build
```

Check that all services are healthy:

```bash
docker compose ps
```

Once running:
- **Storefront:** http://localhost:3000
- **Medusa Admin:** http://localhost:9000/app
- **Visualizer Health:** http://localhost:8000/health
- **Chatbot Health:** http://localhost:8001/health

---

## 3. First-Time Configuration

### A. Create a Medusa Admin User (if needed)
If you need a fresh admin login in Medusa:

```bash
docker compose exec medusa npx medusa user -e admin@safinacarpets.com -p supersecret
```

### B. Set the Medusa Publishable API Key
1. Open **Medusa Admin** (`http://localhost:9000/app`).
2. Go to **Settings → Publishable API Keys** and copy your key (`pk_...`).
3. Paste it into `.env`:
   ```env
   NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_your_key_here
   ```
4. Rebuild the storefront so Next.js bakes the key into the client bundle:
   ```bash
   docker compose up -d --build storefront
   ```

### C. Re-index Chatbot Knowledge Base (Optional)
If you replace `Backend/chatbot/DOCS.pdf` with your own brand documentation, rebuild the Chroma vector index:

```bash
docker compose exec chatbot python -m app.ingest
```

---

## 4. Production Server Checklist

When deploying to a VPS / cloud server with a custom domain (e.g. `https://yourdomain.com` and `https://api.yourdomain.com`):

1. Generate strong 64-character hex secrets for `JWT_SECRET` and `COOKIE_SECRET`:
   ```bash
   openssl rand -hex 32
   ```
2. Update CORS and public URLs in `.env`:
   ```env
   STORE_CORS=https://yourdomain.com
   ADMIN_CORS=https://api.yourdomain.com,https://yourdomain.com
   AUTH_CORS=https://yourdomain.com,https://api.yourdomain.com

   NEXT_PUBLIC_MEDUSA_BACKEND_URL=https://api.yourdomain.com
   NEXT_PUBLIC_BASE_URL=https://yourdomain.com
   VISDECK_ORIGINS=https://yourdomain.com
   ```
3. Rebuild and restart:
   ```bash
   docker compose up -d --build
   ```
4. Place **Nginx** or **Caddy** in front of ports `3000` (storefront) and `9000` (Medusa API/Admin) for automatic SSL/TLS certificates.

---

## 5. Useful Operations

```bash
# Follow logs for all services (or a single service: medusa, storefront, chatbot, visualizer)
docker compose logs -f
docker compose logs -f medusa chatbot

# Stop all services (preserves database & volume data)
docker compose down

# Full reset (WARNING: deletes Postgres, Redis, ChromaDB, and generated images)
docker compose down -v
```

