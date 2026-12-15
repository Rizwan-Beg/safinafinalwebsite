#!/bin/bash
set -u

echo "Starting all Safina Carpets servers (Next.js Storefront + MedusaJS + AI Stack)..."

cd "$(dirname "$0")" || exit 1

cleanup() {
  echo "Stopping all Safina services..."
  # Terminate child process groups cleanly so uvicorn/node workers don't stay orphaned
  pkill -P $$ 2>/dev/null || true
  kill $(jobs -p) 2>/dev/null || true
  exit 0
}
trap cleanup SIGINT SIGTERM EXIT

echo "Starting Medusa.js Backend..."
(cd Backend/safina-medusa/apps/backend && npm run dev) &

echo "Starting Next.js App Router Storefront..."
(cd Frontend/next-storefront && npm run dev) &

if [ -f "Backend/visualizer/venv/bin/activate" ]; then
  echo "Starting Backend Visualizer (AI)..."
  (
    cd Backend/visualizer &&
    source venv/bin/activate &&
    uvicorn main:app --reload --port 8000
  ) &
else
  echo "Warning: Backend/visualizer/venv not found; skipping Visualizer."
fi

if [ -f "Backend/chatbot/venv/bin/activate" ]; then
  echo "Starting Backend Chatbot (AI)..."
  (
    cd Backend/chatbot &&
    source venv/bin/activate &&
    uvicorn app.main:app --reload --port 8001
  ) &
else
  echo "Warning: Backend/chatbot/venv not found; skipping Chatbot."
fi

echo "All servers are starting in the background. Press Ctrl+C to stop all."
wait
