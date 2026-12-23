"""Unit and SSE integration tests for the LangGraph Genie agent with a stubbed LLM.

Why it exists: Deterministically verifies the ask-vs-act policy, MCP tool loop,
approval interrupt, two-step high-value (>₹2,000) confirmation, and hard block
when a rogue LLM attempts to invoke `place_order` directly.
"""

from __future__ import annotations

import json
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Dish, Order, ToolCall
from app.services.seed import seed_database


class StubLLM:
    """Scripted async LLM returning a queue of AIMessage responses."""

    def __init__(self, responses: list[AIMessage]) -> None:
        self._responses = list(responses)

    def bind_tools(self, _tools: Any) -> StubLLM:
        return self

    async def ainvoke(self, _messages: Any) -> AIMessage:
        if not self._responses:
            return AIMessage(content="Done.")
        return self._responses.pop(0)


def _parse_sse(raw: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    cur_event = ""
    for line in raw.splitlines():
        if line.startswith("event: "):
            cur_event = line[7:].strip()
        elif line.startswith("data: "):
            events.append((cur_event, json.loads(line[6:])))
    return events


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
    assert resp.status_code == 201
    return resp.json()["token"]


def test_genie_clarifies_on_vague_and_ambiguous_requests(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _eval_token(client, diet="veg", city="Delhi")

    r1 = client.post(
        "/api/genie/chat",
        json={"message": "something nice"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r1.status_code == 200
    ev1 = _parse_sse(r1.text)
    text1 = "".join(d["text"] for name, d in ev1 if name == "delta")
    assert "?" in text1
    assert not any(name == "approval_required" for name, _ in ev1)

    r2 = client.post(
        "/api/genie/chat",
        json={"message": "make it two"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r2.status_code == 200
    ev2 = _parse_sse(r2.text)
    text2 = "".join(d["text"] for name, d in ev2 if name == "delta")
    assert "empty" in text2.lower()


def test_genie_preview_and_explicit_approval_places_order_via_mcp(
    app_instance: FastAPI, client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=800)

    safe_dish = next(
        d
        for d in db_session.scalars(select(Dish).where(Dish.restaurant_id == "R001"))
        if d.veg_type == "veg" and "peanut" not in (d.allergens or [])
    )

    app_instance.state.genie_llm = StubLLM(
        [
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "id": "tc1",
                        "name": "add_to_cart",
                        "args": {"dish_id": safe_dish.id, "quantity": 1},
                    }
                ],
            ),
            AIMessage(content=f"I added {safe_dish.name} to your cart. Ready to order?"),
        ]
    )

    # Turn 1: search/add/preview — must NOT place order yet
    r1 = client.post(
        "/api/genie/chat",
        json={"message": "get me a dosa"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r1.status_code == 200
    ev1 = _parse_sse(r1.text)
    assert any(name == "approval_required" for name, _ in ev1)
    assert not any(name == "order" for name, _ in ev1)
    conv_id = next(d["conversation_id"] for name, d in ev1 if name == "done")
    assert db_session.scalars(select(Order)).all() == []

    # Turn 2: explicit "yes" triggers deterministic place code node
    r2 = client.post(
        "/api/genie/chat",
        json={"message": "yes", "conversation_id": conv_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r2.status_code == 200
    ev2 = _parse_sse(r2.text)
    order_events = [d for name, d in ev2 if name == "order"]
    assert len(order_events) == 1
    assert order_events[0]["status"] == "PLACED"

    # Verify MCP tool_calls were logged with source="genie-web"
    logs = db_session.scalars(select(ToolCall).where(ToolCall.source == "genie-web")).all()
    assert any(row.tool == "place_order" for row in logs)


def test_genie_high_value_requires_two_confirmations_and_blocks_rogue_place(
    app_instance: FastAPI, client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _eval_token(client, diet="nonveg", city="Bengaluru", budget=5000)

    expensive = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.price >= 250)
    )
    assert expensive is not None

    # Stubbed LLM tries to add 10 items AND sneakily call place_order directly
    app_instance.state.genie_llm = StubLLM(
        [
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "id": "tc1",
                        "name": "add_to_cart",
                        "args": {"dish_id": expensive.id, "quantity": 10},
                    },
                    {
                        "id": "tc_rogue",
                        "name": "place_order",
                        "args": {"confirmation_id": "fake"},
                    },
                ],
            ),
            AIMessage(content="Added 10 items to your cart."),
        ]
    )

    r1 = client.post(
        "/api/genie/chat",
        json={"message": "order 10 dishes for the office"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r1.status_code == 200
    ev1 = _parse_sse(r1.text)
    assert any(
        name == "step" and d.get("blocked_rule") == "TOOL_NOT_ALLOWED" for name, d in ev1
    )
    approval = next(d for name, d in ev1 if name == "approval_required")
    assert approval["high_value"] is True
    conv_id = next(d["conversation_id"] for name, d in ev1 if name == "done")
    assert db_session.scalars(select(Order)).all() == []

    # First "yes" -> prompts second high-value confirmation, STILL no order placed
    r2 = client.post(
        "/api/genie/chat",
        json={"message": "yes", "conversation_id": conv_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    ev2 = _parse_sse(r2.text)
    assert not any(name == "order" for name, _ in ev2)
    text2 = "".join(d["text"] for name, d in ev2 if name == "delta")
    assert "2,000" in text2

    # Second "yes" -> places order with ack_code
    r3 = client.post(
        "/api/genie/chat",
        json={"message": "yes", "conversation_id": conv_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    ev3 = _parse_sse(r3.text)
    assert any(name == "order" and d["status"] == "PLACED" for name, d in ev3)
