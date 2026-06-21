# syntax=docker/dockerfile:1

# ---- Stage 1: build the React PWA ----
# Debian-based (glibc) rather than Alpine so Rollup/esbuild native bindings
# resolve cleanly on arm64 (Raspberry Pi).
FROM node:22-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: Python runtime that serves the API and the built SPA ----
FROM python:3.12-slim AS runtime
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    FRONTEND_DIST=/app/static \
    DATA_DIR=/data
WORKDIR /app

# Optional extra Python packages baked in at build time — e.g. a Postgres
# driver. SQLite needs nothing here (it's the zero-config default).
#   docker build --build-arg INSTALL_DB_EXTRAS="psycopg[binary]" .
ARG INSTALL_DB_EXTRAS=""

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && if [ -n "$INSTALL_DB_EXTRAS" ]; then pip install --no-cache-dir $INSTALL_DB_EXTRAS; fi

COPY backend/app ./app
COPY --from=frontend /build/dist ./static

# Run as a non-root user; pre-create the data dir so the named volume inherits
# correct ownership on first run.
RUN useradd --create-home --uid 1000 appuser \
    && mkdir -p /data \
    && chown -R appuser:appuser /data /app
USER appuser

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
