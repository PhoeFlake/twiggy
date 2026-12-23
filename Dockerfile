# Twiggy Genie backend container (FastAPI + MCP Streamable HTTP + Alembic migrations on start)
FROM python:3.12-slim

WORKDIR /app

# Install uv for fast, reproducible dependency installs
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY backend/pyproject.toml backend/uv.lock /app/backend/
COPY data/twiggy_genie_v1 /app/data/twiggy_genie_v1
COPY backend /app/backend

WORKDIR /app/backend
RUN uv sync --frozen --no-dev

EXPOSE 8000

CMD ["sh", "-c", ".venv/bin/alembic upgrade head && .venv/bin/python -m app.services.seed && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
