#!/bin/bash

# Production startup script
echo "🚀 Starting MIDI Player (Production)..."

# Start backend (virtualenv created by `uv sync` in the Dockerfile)
cd /srv/api
.venv/bin/uvicorn backend.main:app --host 0.0.0.0 --port "${BACKEND_PORT:-8100}" &

# Start frontend
cd /app
./node_modules/.bin/next start -p "${FRONTEND_PORT:-3100}" &

# Wait for all background processes
wait
