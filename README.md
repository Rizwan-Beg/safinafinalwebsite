# Safina Carpets Platform

A full-stack luxury rug e-commerce platform built with **Next.js (App Router)**, **MedusaJS**, **PostgreSQL**, **Redis**, an interactive **Rug Studio**, an **AI Room Visualizer**, and a **RAG AI Concierge + Live Agent Support** system.

---

## One-Click Deployment (Docker Compose)

```bash
cp .env.example .env
docker compose up -d --build
```

- **Storefront:** http://localhost:3000
- **Medusa Admin:** http://localhost:9000/app
- **AI Visualizer API:** http://localhost:8000/health
- **AI Chatbot API:** http://localhost:8001/health

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete setup guide, environment variables, first-time publishable key configuration, and production domain checklist.

---

## Local Development (Without Docker)

To run all services natively on macOS/Linux:

```bash
chmod +x run_all.sh
./run_all.sh
```

Press `Ctrl+C` to stop all local servers.

### Individual Services

1. **MedusaJS Backend** (`Backend/safina-medusa/apps/backend`, Port `9000`)
   ```bash
   cd Backend/safina-medusa/apps/backend && npm run dev
   ```
2. **Next.js Storefront** (`Frontend/next-storefront`, Port `3000`)
   ```bash
   cd Frontend/next-storefront && npm run dev
   ```
3. **AI Room Visualizer** (`Backend/visualizer`, Port `8000`)
   ```bash
   cd Backend/visualizer && source venv/bin/activate && uvicorn main:app --reload --port 8000
   ```
4. **AI Chatbot** (`Backend/chatbot`, Port `8001`)
   ```bash
   cd Backend/chatbot && source venv/bin/activate && uvicorn app.main:app --reload --port 8001
   ```
