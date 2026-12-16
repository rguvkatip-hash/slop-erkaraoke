FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv python3-pip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Backend setup
COPY backend/ ./backend/
RUN python3 -m venv /app/backend/.venv \
    && /app/backend/.venv/bin/pip install --no-cache-dir fastapi uvicorn websockets python-multipart pydantic

# Frontend setup
COPY frontend/package*.json ./frontend/
RUN cd /app/frontend && npm ci
COPY frontend/ ./frontend/
RUN cd /app/frontend && npm run build

ENV PORT=3000
ENV BACKEND_URL=http://127.0.0.1:8000
EXPOSE 3000

CMD ["/bin/sh", "-c", "cd /app/backend && ./.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 & cd /app/frontend && node server.mjs"]
