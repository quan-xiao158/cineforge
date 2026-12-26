FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    CINEFORGE_STORIES_DIR=/app/stories

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv

WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src

RUN uv pip install --system --no-cache . \
    && mkdir -p /app/stories /app/library /app/swaps

EXPOSE 8765

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8765/api/stories > /dev/null || exit 1

CMD ["cineforge", "ui", "--host", "0.0.0.0", "--port", "8765", "--no-open", "--stories-dir", "/app/stories"]
