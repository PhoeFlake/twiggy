"""FastAPI application entrypoint for Twiggy Genie.

Why it exists: Wires CORS, health checks, Commerce REST routes under `/api`,
and the Streamable HTTP MCP server at `/mcp` (accepting both `/mcp` and `/mcp/`
without 307 redirects) with managed MCP session-manager lifespan.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from starlette.types import ASGIApp, Receive, Scope, Send

from app.api.auth import router as auth_router
from app.api.bonus import router as bonus_router
from app.api.commerce import router as commerce_router
from app.api.genie import router as genie_router
from app.api.search import router as search_router
from app.config import get_settings
from app.db import SessionLocal
from app.mcp import create_mcp_asgi_app

settings = get_settings()
logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))


class _MCPPathRouter:
    """ASGI middleware routing `/mcp` and `/mcp/` directly to the MCP ASGI app."""

    def __init__(self, app: ASGIApp, mcp_asgi: ASGIApp) -> None:
        self.app = app
        self.mcp_asgi = mcp_asgi

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("path") in ("/mcp", "/mcp/"):
            forwarded_scope = dict(scope)
            forwarded_scope["path"] = "/"
            forwarded_scope["raw_path"] = b"/"
            await self.mcp_asgi(forwarded_scope, receive, send)
            return
        await self.app(scope, receive, send)


def create_app(session_factory: Callable[[], Session] = SessionLocal) -> FastAPI:
    mcp_server, mcp_asgi = create_mcp_asgi_app(session_factory=session_factory)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        async with mcp_server.session_manager.run():
            yield

    app = FastAPI(
        title="Twiggy Genie API",
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(_MCPPathRouter, mcp_asgi=mcp_asgi)

    @app.get("/health", tags=["system"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "twiggy-genie"}

    app.include_router(auth_router, prefix="/api")
    app.include_router(commerce_router, prefix="/api")
    app.include_router(genie_router, prefix="/api")
    app.include_router(bonus_router, prefix="/api")
    app.include_router(search_router, prefix="/api")
    return app


app = create_app()
