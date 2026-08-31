#!/bin/bash

# Development startup script
# Starts both frontend and backend concurrently

echo "🚀 Starting MIDI Player Development Environment..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 26+ first."
    exit 1
fi

# Check if pnpm is installed
if ! command -v pnpm &> /dev/null; then
    echo "❌ pnpm is not installed. Installing pnpm..."
    npm install -g pnpm@11
fi

# Check if Python is installed
if ! command -v python3 &> /dev/null; then
    echo "❌ Python 3 is not installed. Please install Python 3.13+ first."
    exit 1
fi

# Check if uv is installed
if ! command -v uv &> /dev/null; then
    echo "❌ uv is not installed. Installing uv..."
    curl -LsSf https://astral.sh/uv/install.sh | sh
fi

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
pnpm install

# Install backend dependencies (root pyproject.toml + uv.lock)
echo "📦 Installing backend dependencies..."
uv sync

# Create .env if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cp .env.example .env
fi

FRONTEND_PORT="${FRONTEND_PORT:-3100}"
BACKEND_PORT="${BACKEND_PORT:-8100}"

# Start frontend and backend concurrently
echo "🎬 Starting servers..."
echo "   Frontend: http://localhost:${FRONTEND_PORT}"
echo "   Backend:  http://localhost:${BACKEND_PORT}"
echo "   API Docs: http://localhost:${BACKEND_PORT}/docs"
echo ""

# Use trap to handle Ctrl+C
trap 'kill 0' INT

# Start backend (from the repository root, package-style import)
uv run uvicorn backend.main:app --reload --host 0.0.0.0 --port "${BACKEND_PORT}" &

# Start frontend
pnpm run dev &

# Wait for all background processes
wait

