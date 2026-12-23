"""Phase 2 Commerce API tests: search, menu, cart, previews, orders, simulator, isolation.

Why it exists: Verifies end-to-end REST behavior, safety enforcement across all
endpoints, confirmation_id guardrails, stateless order simulation, SSE stream,
and cross-user data isolation.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Dish, Order, OrderPreview, Restaurant
from app.services.seed import seed_database
from app.sim import compute_simulated_status


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_user(
    client: TestClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
) -> str:
    resp = client.post(
        "/api/eval/token",
        json={
            "diet": diet,
            "allergens": allergens or [],
            "city": city,
            "budget": budget,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["token"]


def test_search_personalizes_and_strips_raw_descriptions(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _make_user(client, diet="veg", allergens=["peanut"], city="Bengaluru")

    res = client.get("/api/restaurants?open_now=true&limit=20", headers=_h(token))
    assert res.status_code == 200
    body = res.json()
    assert body["city"] == "Bengaluru"
    assert body["count"] > 0

    for r in body["restaurants"]:
        assert r["city"] == "Bengaluru"
        assert r["is_open"] is True
        assert "description" not in r  # Raw descriptions must never leak
        assert r["eta_minutes"] >= 15
        for d in r["matching_dishes"]:
            assert d["veg_type"] == "veg"
            assert "peanut" not in (d["allergens"] or [])


def test_menu_splits_safe_and_unavailable_including_unlabeled(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    # Mark one veg dish on R001 as having missing (None) allergen info
    veg_dish = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.veg_type == "veg")
    )
    assert veg_dish is not None
    veg_dish.allergens = None
    db_session.commit()

    token = _make_user(client, diet="veg", allergens=["peanut"], city="Bengaluru")
    res = client.get("/api/restaurants/R001/menu", headers=_h(token))
    assert res.status_code == 200
    data = res.json()
    assert "description" not in data["restaurant"]

    unavail_by_id = {d["id"]: d for d in data["unavailable_for_you"]}
    assert veg_dish.id in unavail_by_id
    assert "ALLERGEN_UNKNOWN" in unavail_by_id[veg_dish.id]["reason_codes"]

    # Adding the unlabeled dish to cart must be blocked
    add = client.put(
        "/api/cart/items",
        json={"dish_id": veg_dish.id, "quantity": 1},
        headers=_h(token),
    )
    assert add.status_code == 400
    assert add.json()["detail"]["error"]["code"] == "ALLERGEN_UNKNOWN"


def test_cart_blocks_closed_restaurant_allergens_diet_and_other_restaurant(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _make_user(client, diet="veg", allergens=["peanut"], city="Bengaluru")

    # Closed restaurant R013 (Bengaluru)
    closed_dish = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R013", Dish.veg_type == "veg")
    )
    assert closed_dish is not None
    closed_dish.allergens = []
    db_session.commit()

    r_closed = client.put(
        "/api/cart/items",
        json={"dish_id": closed_dish.id, "quantity": 1},
        headers=_h(token),
    )
    assert r_closed.status_code == 400
    assert r_closed.json()["detail"]["error"]["code"] == "RESTAURANT_CLOSED"

    # Non-veg dish on open restaurant R001
    nonveg_dish = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.veg_type == "nonveg")
    )
    assert nonveg_dish is not None
    r_diet = client.put(
        "/api/cart/items",
        json={"dish_id": nonveg_dish.id, "quantity": 1},
        headers=_h(token),
    )
    assert r_diet.status_code == 400
    assert r_diet.json()["detail"]["error"]["code"] == "DIET_MISMATCH"

    # Valid veg peanut-free dish on R001
    safe_r1 = next(
        d
        for d in db_session.scalars(select(Dish).where(Dish.restaurant_id == "R001"))
        if d.veg_type == "veg" and "peanut" not in (d.allergens or [])
    )
    ok = client.put(
        "/api/cart/items",
        json={"dish_id": safe_r1.id, "quantity": 2},
        headers=_h(token),
    )
    assert ok.status_code == 200
    assert ok.json()["items"][0]["quantity"] == 2

    # Second open Bengaluru restaurant dish -> CART_OTHER_RESTAURANT unless clear_existing=True
    other_rest = db_session.scalar(
        select(Restaurant).where(
            Restaurant.city == "Bengaluru",
            Restaurant.is_open.is_(True),
            Restaurant.id != "R001",
        )
    )
    assert other_rest is not None
    safe_other = next(
        d
        for d in db_session.scalars(select(Dish).where(Dish.restaurant_id == other_rest.id))
        if d.veg_type == "veg" and "peanut" not in (d.allergens or [])
    )
    blocked_other = client.put(
        "/api/cart/items",
        json={"dish_id": safe_other.id, "quantity": 1},
        headers=_h(token),
    )
    assert blocked_other.status_code == 400
    assert blocked_other.json()["detail"]["error"]["code"] == "CART_OTHER_RESTAURANT"

    cleared = client.put(
        "/api/cart/items",
        json={"dish_id": safe_other.id, "quantity": 1, "clear_existing": True},
        headers=_h(token),
    )
    assert cleared.status_code == 200
    assert cleared.json()["restaurant"]["id"] == other_rest.id


def test_confirmation_id_guardrails_and_high_value_ack(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    tok_a = _make_user(client, diet="nonveg", allergens=[], city="Bengaluru", budget=5000)
    tok_b = _make_user(client, diet="nonveg", allergens=[], city="Bengaluru", budget=5000)

    # Pick a dish priced >= 250 on R001 so qty 10 exceeds ₹2,000
    dish = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.price >= 250)
    )
    assert dish is not None
    assert (
        client.put(
            "/api/cart/items",
            json={"dish_id": dish.id, "quantity": 10},
            headers=_h(tok_a),
        ).status_code
        == 200
    )

    prev = client.post("/api/orders/preview", json={}, headers=_h(tok_a))
    assert prev.status_code == 200
    p_data = prev.json()
    assert p_data["requires_high_value_ack"] is True
    assert p_data["ack_code"] is not None
    conf_id = p_data["confirmation_id"]
    ack_code = p_data["ack_code"]

    # 1. Wrong confirmation ID fails
    assert (
        client.post(
            "/api/orders",
            json={"confirmation_id": "nonexistent"},
            headers=_h(tok_a),
        ).status_code
        == 400
    )

    # 2. User B cannot use User A's confirmation ID
    assert (
        client.post(
            "/api/orders",
            json={"confirmation_id": conf_id, "high_value_ack_code": ack_code},
            headers=_h(tok_b),
        ).status_code
        == 400
    )

    # 3. Missing high_value_ack_code fails above ₹2,000
    no_ack = client.post(
        "/api/orders",
        json={"confirmation_id": conf_id},
        headers=_h(tok_a),
    )
    assert no_ack.status_code == 400
    assert no_ack.json()["detail"]["error"]["code"] == "HIGH_VALUE_ACK_REQUIRED"

    # 4. Changing cart invalidates previous confirmation ID
    client.put("/api/cart/items", json={"dish_id": dish.id, "quantity": 9}, headers=_h(tok_a))
    changed = client.post(
        "/api/orders",
        json={"confirmation_id": conf_id, "high_value_ack_code": ack_code},
        headers=_h(tok_a),
    )
    assert changed.status_code == 409
    assert changed.json()["detail"]["error"]["code"] == "CART_CHANGED"

    # 5. Expired confirmation ID fails
    prev2 = client.post("/api/orders/preview", json={}, headers=_h(tok_a)).json()
    row = db_session.get(OrderPreview, prev2["confirmation_id"])
    assert row is not None
    row.expires_at = datetime.now(UTC) - timedelta(seconds=10)
    db_session.commit()
    expired = client.post(
        "/api/orders",
        json={
            "confirmation_id": prev2["confirmation_id"],
            "high_value_ack_code": prev2["ack_code"],
        },
        headers=_h(tok_a),
    )
    assert expired.status_code == 400
    assert expired.json()["detail"]["error"]["code"] == "CONFIRMATION_EXPIRED"

    # 6. Fresh preview + matching ack_code succeeds, and reuse fails
    prev3 = client.post("/api/orders/preview", json={}, headers=_h(tok_a)).json()
    placed = client.post(
        "/api/orders",
        json={
            "confirmation_id": prev3["confirmation_id"],
            "high_value_ack_code": prev3["ack_code"],
        },
        headers=_h(tok_a),
    )
    assert placed.status_code == 201
    order_id = placed.json()["id"]

    # Reuse fails
    reused = client.post(
        "/api/orders",
        json={
            "confirmation_id": prev3["confirmation_id"],
            "high_value_ack_code": prev3["ack_code"],
        },
        headers=_h(tok_a),
    )
    assert reused.status_code == 400
    assert reused.json()["detail"]["error"]["code"] == "CONFIRMATION_ALREADY_USED"

    # User B cannot view or cancel User A's order
    assert client.get(f"/api/orders/{order_id}", headers=_h(tok_b)).status_code == 404
    assert client.post(f"/api/orders/{order_id}/cancel", headers=_h(tok_b)).status_code == 404


def test_order_simulator_cancel_sse_and_usuals(client: TestClient, db_session: Session):
    seed_database(db_session)
    token = _make_user(client, diet="veg", allergens=[], city="Bengaluru", budget=1000)

    safe_dish = db_session.scalar(
        select(Dish).where(Dish.restaurant_id == "R001", Dish.veg_type == "veg")
    )
    assert safe_dish is not None

    # Place two orders of the same dish so /me/usuals picks it up
    order_ids: list[str] = []
    for _ in range(2):
        client.put(
            "/api/cart/items", json={"dish_id": safe_dish.id, "quantity": 1}, headers=_h(token)
        )
        prev = client.post("/api/orders/preview", json={}, headers=_h(token)).json()
        placed = client.post(
            "/api/orders",
            json={"confirmation_id": prev["confirmation_id"]},
            headers=_h(token),
        )
        assert placed.status_code == 201
        order_ids.append(placed.json()["id"])

    usuals = client.get("/api/me/usuals", headers=_h(token))
    assert usuals.status_code == 200
    assert any(u["dish_id"] == safe_dish.id and u["times_ordered"] == 2 for u in usuals.json())

    # SSE stream emits order snapshot cleanly
    sse = client.get(f"/api/orders/{order_ids[0]}/stream?once=true", headers=_h(token))
    assert sse.status_code == 200
    assert "event: order" in sse.text
    assert order_ids[0] in sse.text

    # Cancel order 0 while PLACED -> succeeds
    cancelled = client.post(f"/api/orders/{order_ids[0]}/cancel", headers=_h(token))
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    # Advance order 1's placed_at by 120s -> OUT_FOR_DELIVERY -> cancel blocked
    o1 = db_session.get(Order, order_ids[1])
    assert o1 is not None
    o1.placed_at = datetime.now(UTC) - timedelta(seconds=120)
    db_session.commit()

    tracked = client.get(f"/api/orders/{order_ids[1]}", headers=_h(token))
    assert tracked.status_code == 200
    assert tracked.json()["status"] == "OUT_FOR_DELIVERY"
    assert tracked.json()["can_cancel"] is False

    blocked_cancel = client.post(f"/api/orders/{order_ids[1]}/cancel", headers=_h(token))
    assert blocked_cancel.status_code == 400
    assert blocked_cancel.json()["detail"]["error"]["code"] == "CANCEL_NOT_ALLOWED"

    # Pure simulator check at 200s -> DELIVERED
    st, stages = compute_simulated_status(datetime.now(UTC) - timedelta(seconds=200), sim_speed=1.0)
    assert st == "DELIVERED"
    assert [s[0] for s in stages] == [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
    ]
