# Multi-stage Dockerfile for MIDI Player

# Stage 1: Build frontend
FROM node:26-alpine AS frontend-builder

WORKDIR /app

# NEXT_PUBLIC_* values are inlined into the client bundle at build time.
ARG NEXT_PUBLIC_API_URL=http://localhost:8100
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm install -g pnpm@11

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build

# Stage 2: Backend (root pyproject.toml + uv.lock are the single dependency source)
FROM python:3.13-slim AS backend

WORKDIR /srv/api

RUN pip install --no-cache-dir uv

COPY pyproject.toml uv.lock ./
COPY backend/ ./backend/
RUN uv sync --frozen --no-dev

# Stage 3: Production
FROM python:3.13-slim

WORKDIR /app

# Install Node.js for Next.js
RUN apt-get update && apt-get install -y curl \
    && curl -fsSL https://deb.nodesource.com/setup_26.x | bash - \
    && apt-get install -y nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Copy frontend build
COPY --from=frontend-builder /app/.next ./.next
COPY --from=frontend-builder /app/public ./public
COPY --from=frontend-builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=frontend-builder /app/node_modules ./node_modules

# Copy backend project with its virtualenv (same base image, so the venv's
# interpreter symlinks resolve)
COPY --from=backend /srv/api /srv/api

# Expose ports
EXPOSE 3100 8100

# Start script
COPY scripts/start-prod.sh ./
RUN chmod +x start-prod.sh

CMD ["./start-prod.sh"]
