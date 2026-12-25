"""Tests for live search suggestions (`GET /api/search/suggest`) and search history.

Why it exists: Verifies prefix/contains/typo ranking, diet hiding, allergen
grey-out warnings, per-type caps (3 grouped vs 7 filtered), and 10-item history
pruning with per-user isolation.
"""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.services.seed import seed_database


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


def test_search_suggest_grouping_typo_diet_and_allergen_flags(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru")
    h = {"Authorization": f"Bearer {token}"}

    # Empty query returns popular cuisines + recent searches
    empty = client.get("/api/search/suggest?q=", headers=h)
    assert empty.status_code == 200
    assert len(empty.json()["popular_cuisines"]) > 0

    # Grouped query caps each section at 3
    grouped = client.get("/api/search/suggest?q=dosa", headers=h).json()
    assert len(grouped["dishes"]) <= 3
    assert len(grouped["restaurants"]) <= 3
    assert len(grouped["dishes"]) > 0
    assert all(d["veg_type"] == "veg" for d in grouped["dishes"])

    # Type-filtered query returns up to 7
    only_dishes = client.get("/api/search/suggest?q=dosa&type=dish", headers=h).json()
    assert len(only_dishes["dishes"]) <= 7
    assert only_dishes["restaurants"] == []
    assert only_dishes["cuisines"] == []

    # Typo tolerance: "masla" matches Masala Dosa
    typo = client.get("/api/search/suggest?q=masla&type=dish", headers=h).json()
    assert any("masala" in d["name"].lower() for d in typo["dishes"])

    # Allergen dish ("peanut") is shown as unsafe with reason, never silently safe
    peanut = client.get("/api/search/suggest?q=peanut&type=dish", headers=h).json()
    assert len(peanut["dishes"]) > 0
    assert any(
        d["unsafe"] is True and "peanut" in d["unsafe_reason"].lower() for d in peanut["dishes"]
    )

    # Veg user never sees chicken dishes
    chicken = client.get("/api/search/suggest?q=chicken&type=dish", headers=h).json()
    assert chicken["dishes"] == []


def test_search_history_keeps_last_10_and_isolates_users(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    tok_a = _eval_token(client, diet="veg", city="Bengaluru")
    tok_b = _eval_token(client, diet="veg", city="Bengaluru")

    for i in range(12):
        r = client.post(
            "/api/search/history",
            json={"query": f"dish {i}", "type": "dish"},
            headers={"Authorization": f"Bearer {tok_a}"},
        )
        assert r.status_code == 201

    hist_a = client.get(
        "/api/search/suggest?q=", headers={"Authorization": f"Bearer {tok_a}"}
    ).json()["recent"]
    assert len(hist_a) == 10
    assert hist_a[0]["query"] == "dish 11"

    # User B sees empty history
    hist_b = client.get(
        "/api/search/suggest?q=", headers={"Authorization": f"Bearer {tok_b}"}
    ).json()["recent"]
    assert hist_b == []
