# Multi-stage Dockerfile for MIDI Player

# Stage 1: Build frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Backend
FROM python:3.13-slim AS backend

WORKDIR /app

# Install uv
RUN pip install uv

# Copy backend files
COPY backend/pyproject.toml backend/requirements.txt ./
RUN uv pip install --system -r requirements.txt

COPY backend/ .

# Stage 3: Production
FROM python:3.13-slim

WORKDIR /app

# Install Node.js for Next.js
RUN apt-get update && apt-get install -y curl \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Copy frontend build
COPY --from=frontend-builder /app/.next ./.next
COPY --from=frontend-builder /app/public ./public
COPY --from=frontend-builder /app/package*.json ./
COPY --from=frontend-builder /app/node_modules ./node_modules

# Copy backend
COPY --from=backend /app /backend
COPY --from=backend /usr/local /usr/local

# Expose ports
EXPOSE 3000 8000

# Start script
COPY scripts/start-prod.sh ./
RUN chmod +x start-prod.sh

CMD ["./start-prod.sh"]

