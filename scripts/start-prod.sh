#!/bin/bash

# Production startup script
echo "🚀 Starting MIDI Player (Production)..."

# Start backend
cd /backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000 &

# Start frontend
cd /app
npm start &

# Wait for all background processes
wait

