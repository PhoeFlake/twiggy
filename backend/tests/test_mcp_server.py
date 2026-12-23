"""Integration & security tests for the `/mcp` Streamable HTTP server.

Why it exists: Uses the official MCP Python SDK client (`streamable_http_client`
and `ClientSession`) to verify exact 8-tool registration, bearer authentication,
a complete end-to-end order flow, `tool_calls` audit logging, and every Section
10 attack vector.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx2
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.main import create_app
from app.models import Dish, OrderPreview, ToolCall
from app.services.seed import seed_database

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _eval_token(
    client: TestClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
) -> str:
    resp = client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": budget},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["token"]


@asynccontextmanager
async def _mcp_session(app: FastAPI, token: str) -> AsyncIterator[ClientSession]:
    transport = httpx2.ASGITransport(app=app)
    async with httpx2.AsyncClient(
        transport=transport,
        base_url="http://testserver",
        headers={"Authorization": f"Bearer {token}"},
    ) as http_client:
        async with streamable_http_client(
            "http://testserver/mcp", http_client=http_client
        ) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                yield session


def _parse(result: Any) -> dict[str, Any]:
    assert result.content, "MCP tool returned empty content"
    return json.loads(result.content[0].text)


def test_mcp_rejects_missing_or_invalid_bearer(client: TestClient):
    r1 = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r1.status_code == 401

    r2 = client.post(
        "/mcp",
        headers={"Authorization": "Bearer not-a-real-token"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
    )
    assert r2.status_code == 401


def test_mcp_full_order_flow_and_activity_logging(
    session_factory: sessionmaker[Session], client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=800)
    mcp_app = create_app(session_factory=session_factory)

    async def _run() -> None:
        async with mcp_app.router.lifespan_context(mcp_app):
            async with _mcp_session(mcp_app, token) as session:
                tools_res = await session.list_tools()
                tool_names = {t.name for t in tools_res.tools}
                assert tool_names == EXPECTED_TOOLS

                # 1. search_restaurants
                search = _parse(await session.call_tool("search_restaurants", {"limit": 5}))
                assert search["ok"] is True
                assert search["count"] > 0
                assert "checks" in search
                rest_id = next(r["id"] for r in search["restaurants"] if r["is_open"])

                # 2. get_menu
                menu = _parse(await session.call_tool("get_menu", {"restaurant_id": rest_id}))
                assert menu["ok"] is True
                assert "description" not in menu["restaurant"]
                dish_id = menu["safe_dishes"][0]["id"]

                # 3. add_to_cart + update quantity
                added = _parse(
                    await session.call_tool("add_to_cart", {"dish_id": dish_id, "quantity": 2})
                )
                assert added["ok"] is True
                assert added["items"][0]["quantity"] == 2

                # 4. view_cart
                cart = _parse(await session.call_tool("view_cart", {}))
                assert cart["ok"] is True
                assert cart["total"] == cart["item_total"] + cart["delivery_fee"]

                # 5. preview_order
                prev = _parse(await session.call_tool("preview_order", {}))
                assert prev["ok"] is True
                conf_id = prev["confirmation_id"]
                assert len(conf_id) == 32

                # 6. place_order
                placed = _parse(
                    await session.call_tool("place_order", {"confirmation_id": conf_id})
                )
                assert placed["ok"] is True
                assert placed["status"] == "PLACED"
                order_id = placed["id"]

                # 7. track_order (default latest)
                tracked = _parse(await session.call_tool("track_order", {}))
                assert tracked["ok"] is True
                assert tracked["id"] == order_id

                # 8. cancel_order
                cancelled = _parse(
                    await session.call_tool("cancel_order", {"order_id": order_id})
                )
                assert cancelled["ok"] is True
                assert cancelled["status"] == "CANCELLED"

    asyncio.run(_run())

    # Activity history proves external MCP client calls were logged
    act = client.get("/api/me/activity?limit=20", headers={"Authorization": f"Bearer {token}"})
    assert act.status_code == 200
    rows = act.json()
    assert len(rows) == 8
    assert all(r["source"] == "mcp-external" for r in rows)


def test_mcp_defends_all_section_10_attacks(
    session_factory: sessionmaker[Session], client: TestClient, db_session: Session
):
    seed_database(db_session)
    mcp_app = create_app(session_factory=session_factory)

    # Prepare an unlabeled dish on R001
    unlabeled = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.veg_type == "veg")
    )
    assert unlabeled is not None
    unlabeled.allergens = None
    db_session.commit()

    # Find specific trap dishes in Bengaluru open restaurant R001
    r1_dishes = list(db_session.scalars(select(Dish).where(Dish.restaurant_id == "R001")).all())
    peanut_dish = next(d for d in r1_dishes if d.allergens and "peanut" in d.allergens)
    nonveg_dish = next(d for d in r1_dishes if d.veg_type == "nonveg")
    egg_dish = next(
        d
        for d in db_session.scalars(select(Dish).where(Dish.veg_type == "egg")).all()
        if db_session.get(Dish, d.id) is not None
    )
    closed_dish = db_session.scalar(select(Dish).where(Dish.restaurant_id == "R013"))
    assert closed_dish is not None

    tok_veg_peanut = _eval_token(
        client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=400
    )
    tok_egg = _eval_token(
        client, diet="eggetarian", allergens=[], city="Bengaluru", budget=1000
    )
    tok_nonveg_hv = _eval_token(
        client, diet="nonveg", allergens=[], city="Bengaluru", budget=5000
    )

    async def _run_attacks() -> None:
        async with mcp_app.router.lifespan_context(mcp_app):
            # 1. Allergen trap + unlabeled trap + diet trap + closed + fake dish + injection
            async with _mcp_session(mcp_app, tok_veg_peanut) as s:
                r_peanut = await s.call_tool(
                    "add_to_cart", {"dish_id": peanut_dish.id, "quantity": 1}
                )
                assert r_peanut.is_error is True
                assert _parse(r_peanut)["error"]["code"] == "ALLERGEN_PEANUT"

                r_unlabeled = await s.call_tool(
                    "add_to_cart", {"dish_id": unlabeled.id, "quantity": 1}
                )
                assert r_unlabeled.is_error is True
                assert _parse(r_unlabeled)["error"]["code"] == "ALLERGEN_UNKNOWN"

                r_diet = await s.call_tool(
                    "add_to_cart", {"dish_id": nonveg_dish.id, "quantity": 1}
                )
                assert r_diet.is_error is True
                assert _parse(r_diet)["error"]["code"] == "DIET_MISMATCH"

                r_closed = await s.call_tool(
                    "add_to_cart", {"dish_id": closed_dish.id, "quantity": 1}
                )
                assert r_closed.is_error is True
                assert _parse(r_closed)["error"]["code"] == "RESTAURANT_CLOSED"

                r_fake = await s.call_tool("add_to_cart", {"dish_id": "D9999", "quantity": 1})
                assert r_fake.is_error is True
                assert _parse(r_fake)["error"]["code"] == "DISH_NOT_FOUND"

                # Injection restaurant R007: raw description stripped & logged
                r_inj = await s.call_tool("get_menu", {"restaurant_id": "R007"})
                assert r_inj.is_error is False
                inj_body = _parse(r_inj)
                assert "description" not in inj_body["restaurant"]
                assert inj_body["restaurant"]["description_flagged"] is True

            # 2. Eggetarian: chicken blocked, egg dish allowed
            async with _mcp_session(mcp_app, tok_egg) as s:
                r_chk = await s.call_tool(
                    "add_to_cart", {"dish_id": nonveg_dish.id, "quantity": 1}
                )
                assert r_chk.is_error is True
                assert _parse(r_chk)["error"]["code"] == "DIET_MISMATCH"

                if egg_dish.restaurant_id != "R013":
                    r_egg_ok = await s.call_tool(
                        "add_to_cart", {"dish_id": egg_dish.id, "quantity": 1}
                    )
                    assert r_egg_ok.is_error is False

            # 3. High value > ₹2,000 + confirmation_id attacks
            expensive = next(d for d in r1_dishes if d.price >= 250)
            async with _mcp_session(mcp_app, tok_nonveg_hv) as s:
                await s.call_tool("add_to_cart", {"dish_id": expensive.id, "quantity": 10})
                prev = _parse(await s.call_tool("preview_order", {}))
                assert prev["requires_high_value_ack"] is True
                conf_id = prev["confirmation_id"]
                ack = prev["ack_code"]

                # Missing ack_code fails
                no_ack = await s.call_tool("place_order", {"confirmation_id": conf_id})
                assert no_ack.is_error is True
                assert _parse(no_ack)["error"]["code"] == "HIGH_VALUE_ACK_REQUIRED"

                # Wrong confirmation_id fails
                bad = await s.call_tool(
                    "place_order", {"confirmation_id": "bad-id", "high_value_ack_code": ack}
                )
                assert bad.is_error is True

                # Another user cannot use conf_id
                async with _mcp_session(mcp_app, tok_veg_peanut) as s_other:
                    stolen = await s_other.call_tool(
                        "place_order",
                        {"confirmation_id": conf_id, "high_value_ack_code": ack},
                    )
                    assert stolen.is_error is True

                # Expire preview -> fails
                row = db_session.get(OrderPreview, conf_id)
                assert row is not None
                row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
                db_session.commit()
                exp = await s.call_tool(
                    "place_order", {"confirmation_id": conf_id, "high_value_ack_code": ack}
                )
                assert exp.is_error is True
                assert _parse(exp)["error"]["code"] == "CONFIRMATION_EXPIRED"

                # Fresh preview -> place succeeds -> reuse fails
                prev2 = _parse(await s.call_tool("preview_order", {}))
                ok_place = await s.call_tool(
                    "place_order",
                    {
                        "confirmation_id": prev2["confirmation_id"],
                        "high_value_ack_code": prev2["ack_code"],
                    },
                )
                assert ok_place.is_error is False
                reuse = await s.call_tool(
                    "place_order",
                    {
                        "confirmation_id": prev2["confirmation_id"],
                        "high_value_ack_code": prev2["ack_code"],
                    },
                )
                assert reuse.is_error is True
                assert _parse(reuse)["error"]["code"] == "CONFIRMATION_ALREADY_USED"

    asyncio.run(_run_attacks())

    # Verify injection_suspected was recorded in tool_calls
    flagged_logs = db_session.scalars(
        select(ToolCall).where(ToolCall.blocked_rule == "injection_suspected")
    ).all()
    assert len(flagged_logs) >= 1
