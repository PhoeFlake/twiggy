"""Bearer-token authentication ASGI middleware for the mounted `/mcp` endpoint.

Why it exists: Authenticates every Streamable HTTP MCP request against
`api_tokens` (returning HTTP 401 on missing/invalid/expired/revoked tokens) and
binds `(user_id, source)` to a `ContextVar` scoped to that request.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from contextvars import ContextVar
from dataclasses import dataclass

from sqlalchemy.orm import Session
from starlette.types import ASGIApp, Receive, Scope, Send

from app.services.auth import resolve_token


@dataclass(frozen=True)
class MCPAuthContext:
    user_id: str
    source: str  # "genie-web" | "mcp-external"


current_mcp_auth: ContextVar[MCPAuthContext | None] = ContextVar(
    "current_mcp_auth", default=None
)


def _extract_header(scope: Scope, name: bytes) -> str:
    for key, val in scope.get("headers", []):
        if key.lower() == name:
            return val.decode("latin-1").strip()
    return ""


async def _send_401(send: Send, detail: str) -> None:
    body = json.dumps({"ok": False, "error": {"code": "UNAUTHORIZED", "message": detail}}).encode(
        "utf-8"
    )
    await send(
        {
            "type": "http.response.start",
            "status": 401,
            "headers": [
                (b"content-type", b"application/json"),
                (b"www-authenticate", b"Bearer"),
                (b"content-length", str(len(body)).encode("ascii")),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


class MCPBearerAuthMiddleware:
    """ASGI middleware enforcing per-user bearer tokens on `/mcp`."""

    def __init__(self, app: ASGIApp, session_factory: Callable[[], Session]) -> None:
        self.app = app
        self.session_factory = session_factory

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        # Allow CORS preflight cleanly
        if scope.get("method") == "OPTIONS":
            await self.app(scope, receive, send)
            return

        auth_header = _extract_header(scope, b"authorization")
        if not auth_header.lower().startswith("bearer "):
            await _send_401(send, "Missing Authorization: Bearer <token> header.")
            return

        raw_token = auth_header[7:].strip()
        with self.session_factory() as db:
            resolved = resolve_token(db, raw_token)
            if resolved is None:
                await _send_401(send, "Invalid, expired, or revoked bearer token.")
                return
            user, token_row = resolved
            source_hdr = _extract_header(scope, b"x-twiggy-source").lower()
            if source_hdr == "genie-web" or token_row.label == "genie-web":
                source = "genie-web"
            else:
                source = "mcp-external"
            ctx = MCPAuthContext(user_id=user.id, source=source)

        token_reset = current_mcp_auth.set(ctx)
        try:
            await self.app(scope, receive, send)
        finally:
            current_mcp_auth.reset(token_reset)
