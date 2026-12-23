"""Tests for Phase 8 bonus features: Hinglish, time-of-day suggestions, and group orders.

Why it exists: Verifies Hinglish allergen synonym + approval handling, IST
meal-slot safe suggestions, and shared-link group order creation, friend item
addition (with host safety enforcement), and cart merge.
"""

from __future__ import annotations

import json

from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Dish
from app.services.seed import seed_database


class _StubLLM:
    def __init__(self, responses: list[AIMessage]) -> None:
        self._responses = list(responses)

    def bind_tools(self, _tools):
        return self

    async def ainvoke(self, _messages):
        return self._responses.pop(0) if self._responses else AIMessage(content="Haan, done!")


def _parse_sse(raw: str):
    events = []
    cur = ""
    for line in raw.splitlines():
        if line.startswith("event: "):
            cur = line[7:].strip()
        elif line.startswith("data: "):
            events.append((cur, json.loads(line[6:])))
    return events


def _eval_token(
    client: TestClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
) -> str:
    resp = client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": 500},
    )
    assert resp.status_code == 201
    return resp.json()["token"]


def test_hinglish_ordering_and_haan_approval(
    app_instance: FastAPI, client: TestClient, db_session: Session
):
    seed_database(db_session)
    # "mungfali" normalizes to "peanut"
    token = _eval_token(client, diet="veg", allergens=["mungfali"], city="Bengaluru")
    safe_dish = next(
        d
        for d in db_session.scalars(select(Dish).where(Dish.restaurant_id == "R001"))
        if d.veg_type == "veg" and "peanut" not in (d.allergens or [])
    )
    app_instance.state.genie_llm = _StubLLM(
        [
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "id": "h1",
                        "name": "add_to_cart",
                        "args": {"dish_id": safe_dish.id, "quantity": 1},
                    }
                ],
            ),
            AIMessage(
                content="Bina mungfali ke veg dish cart mein add kar diya hai. Order karein?"
            ),
        ]
    )

    r1 = client.post(
        "/api/genie/chat",
        json={"message": "kuch spicy do, 300 ke andar, bina mungfali ke"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r1.status_code == 200
    ev1 = _parse_sse(r1.text)
    assert any(n == "approval_required" for n, _ in ev1)
    conv_id = next(d["conversation_id"] for n, d in ev1 if n == "done")

    # Hinglish confirmation "haan" places the order
    r2 = client.post(
        "/api/genie/chat",
        json={"message": "haan", "conversation_id": conv_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    ev2 = _parse_sse(r2.text)
    assert any(n == "order" and d["status"] == "PLACED" for n, d in ev2)


def test_time_of_day_suggestions_respect_profile(client: TestClient, db_session: Session):
    seed_database(db_session)
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru")

    morning = client.get(
        "/api/me/suggestions?hour_ist=8", headers={"Authorization": f"Bearer {token}"}
    )
    assert morning.status_code == 200
    body = morning.json()
    assert body["slot"] == "breakfast"
    assert len(body["suggestions"]) > 0
    for s in body["suggestions"]:
        assert s["veg_type"] == "veg"

    dinner = client.get(
        "/api/me/suggestions?hour_ist=21", headers={"Authorization": f"Bearer {token}"}
    )
    assert dinner.status_code == 200
    assert dinner.json()["slot"] == "dinner"


def test_group_order_shared_link_and_host_merge(client: TestClient, db_session: Session):
    seed_database(db_session)
    host_token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru")
    headers = {"Authorization": f"Bearer {host_token}"}

    created = client.post(
        "/api/groups",
        json={"restaurant_id": "R001", "title": "Friday Team Lunch"},
        headers=headers,
    )
    assert created.status_code == 201
    code = created.json()["code"]

    # Public read via shared code (no auth needed for friends)
    public_view = client.get(f"/api/groups/{code}")
    assert public_view.status_code == 200
    safe_dish_id = public_view.json()["safe_menu"][0]["id"]

    # Friend trying to add a non-veg dish is blocked by host's veg rule
    nonveg = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.veg_type == "nonveg")
    )
    assert nonveg is not None
    blocked = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Rohan", "dish_id": nonveg.id, "quantity": 1},
    )
    assert blocked.status_code == 400

    # Two friends add safe dishes without needing accounts
    a1 = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Rohan", "dish_id": safe_dish_id, "quantity": 1},
    )
    assert a1.status_code == 201
    a2 = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Priya", "dish_id": safe_dish_id, "quantity": 2},
    )
    assert a2.status_code == 201
    assert len(a2.json()["items"]) == 2

    # Host merges all friend items into their cart (1 + 2 = 3)
    merged = client.post(f"/api/groups/{code}/merge", headers=headers)
    assert merged.status_code == 200
    assert merged.json()["items"][0]["quantity"] == 3
