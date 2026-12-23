"""FastAPI application entrypoint for Twiggy Genie.

Why it exists: Wires CORS, health checks, Commerce REST routes under `/api`,
and (in later phases) the Streamable HTTP MCP server at `/mcp` and Genie agent.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.commerce import router as commerce_router
from app.config import get_settings

settings = get_settings()
logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))


def create_app() -> FastAPI:
    app = FastAPI(
        title="Twiggy Genie API",
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", tags=["system"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "twiggy-genie"}

    app.include_router(auth_router, prefix="/api")
    app.include_router(commerce_router, prefix="/api")
    return app


app = create_app()
