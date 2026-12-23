"""In-process MCP Streamable HTTP client used by the Genie agent.

Why it exists: Guarantees that Genie talks to Twiggy ONLY through the `/mcp`
Streamable HTTP endpoint with the user's bearer token (marking `X-Twiggy-Source:
genie-web`), exercising the exact same auth, schemas, rules, and `tool_calls`
logging as external MCP clients without deadlocking single-worker hosts.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx2
from fastapi import FastAPI
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client


class TwiggyMCPClient:
    """Thin async wrapper around an active MCP ClientSession."""

    def __init__(self, session: ClientSession) -> None:
        self._session = session

    async def call_tool(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        result = await self._session.call_tool(name, arguments or {})
        raw_text = result.content[0].text if result.content else "{}"
        parsed = json.loads(raw_text)
        parsed["_is_error"] = bool(result.is_error)
        return parsed


@asynccontextmanager
async def open_genie_mcp_client(
    app: FastAPI,
    bearer_token: str,
) -> AsyncIterator[TwiggyMCPClient]:
    """Open an authenticated MCP session against `/mcp` via ASGI transport."""
    transport = httpx2.ASGITransport(app=app)
    headers = {
        "Authorization": f"Bearer {bearer_token}",
        "X-Twiggy-Source": "genie-web",
    }
    async with httpx2.AsyncClient(
        transport=transport,
        base_url="http://twiggy.internal",
        headers=headers,
    ) as http_client:
        async with streamable_http_client(
            "http://twiggy.internal/mcp", http_client=http_client
        ) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                yield TwiggyMCPClient(session)
