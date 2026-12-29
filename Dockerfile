FROM node:24-bookworm-slim AS web
WORKDIR /project/web
ENV NEXT_TELEMETRY_DISABLED=1
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY backend/seed.json ../backend/seed.json
COPY hosting/guard.mjs ../hosting/guard.mjs
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm AS service
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY backend/requirements.txt backend/requirements.txt
RUN python -m pip install --no-cache-dir -r backend/requirements.txt \
 && useradd --create-home --uid 10001 flowdesk
COPY backend/ backend/
COPY --from=web /project/web/out web/out
RUN mkdir -p /app/backend/data && chown flowdesk /app/backend/data
USER flowdesk
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/api/health', timeout=3)"
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
