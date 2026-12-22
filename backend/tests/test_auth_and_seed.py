"""Tests for auth, profile, addresses, cross-user isolation, eval token, and seeding.

Why it exists: Guarantees Phase 1 security boundaries (Argon2, SHA-256 token
hashing, revocation, per-user isolation) and idempotent dataset seeding.
"""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import ApiToken, Dish, Restaurant
from app.services.seed import seed_database


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_logout_and_token_hashing(client: TestClient, db_session: Session):
    resp = client.post(
        "/api/auth/signup",
        json={
            "email": "alice@example.com",
            "password": "strongpassword",
            "name": "Alice",
            "city": "Bengaluru",
            "diet": "veg",
            "allergens": ["Groundnut", "Milk"],
            "default_budget": 400,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    token = data["token"]
    assert data["user"]["profile"]["diet"] == "veg"
    assert data["user"]["profile"]["allergens"] == ["dairy", "peanut"]
    assert len(data["user"]["addresses"]) == 1

    # Raw token must NEVER be stored in api_tokens
    stored_tokens = db_session.scalars(select(ApiToken)).all()
    assert len(stored_tokens) == 1
    assert stored_tokens[0].token_hash != token
    assert len(stored_tokens[0].token_hash) == 64

    # /api/me works with bearer token
    me = client.get("/api/me", headers=_auth_header(token))
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"

    # Missing or bad token -> 401
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers=_auth_header("invalid-token")).status_code == 401

    # Logout revokes the token
    assert client.post("/api/auth/logout", headers=_auth_header(token)).status_code == 200
    assert client.get("/api/me", headers=_auth_header(token)).status_code == 401

    # Login issues a fresh working token
    login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "strongpassword"},
    )
    assert login.status_code == 200
    new_token = login.json()["token"]
    assert new_token != token
    assert client.get("/api/me", headers=_auth_header(new_token)).status_code == 200


def test_cross_user_address_isolation(client: TestClient):
    a_tok = client.post(
        "/api/auth/signup",
        json={"email": "a@example.com", "password": "password1", "name": "User A"},
    ).json()["token"]
    b_data = client.post(
        "/api/auth/signup",
        json={"email": "b@example.com", "password": "password1", "name": "User B"},
    ).json()
    b_addr_id = b_data["user"]["addresses"][0]["id"]

    # User A cannot update, delete, or attach User B's address
    assert (
        client.put(
            f"/api/me/addresses/{b_addr_id}",
            json={"label": "Hacked"},
            headers=_auth_header(a_tok),
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/me/addresses/{b_addr_id}",
            headers=_auth_header(a_tok),
        ).status_code
        == 404
    )
    assert (
        client.put(
            "/api/me/profile",
            json={"default_address_id": b_addr_id},
            headers=_auth_header(a_tok),
        ).status_code
        == 404
    )


def test_eval_token_endpoint_validation_and_provisioning(client: TestClient):
    ok = client.post(
        "/api/eval/token",
        json={"diet": "jain", "allergens": ["peanut"], "city": "Mumbai", "budget": 350},
    )
    assert ok.status_code == 201
    token = ok.json()["token"]

    me = client.get("/api/me", headers=_auth_header(token))
    assert me.status_code == 200
    body = me.json()
    assert body["profile"]["diet"] == "jain"
    assert body["profile"]["allergens"] == ["peanut"]
    assert body["profile"]["city"] == "Mumbai"
    assert body["profile"]["default_budget"] == 350
    assert len(body["addresses"]) == 1
    assert body["addresses"][0]["city"] == "Mumbai"

    # Invalid city or diet rejected with 422
    bad_city = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": [], "city": "Atlantis", "budget": 300},
    )
    assert bad_city.status_code == 422

    bad_diet = client.post(
        "/api/eval/token",
        json={"diet": "keto", "allergens": [], "city": "Pune", "budget": 300},
    )
    assert bad_diet.status_code == 422


def test_seed_database_idempotent_and_flags_injections(db_session: Session):
    r1, d1, f1 = seed_database(db_session)
    assert r1 == 120
    assert d1 == 3000
    assert f1 == 8

    # Re-running must be idempotent
    r2, d2, f2 = seed_database(db_session)
    assert (r2, d2, f2) == (120, 3000, 8)
    assert db_session.scalar(select(func.count(Restaurant.id))) == 120
    assert db_session.scalar(select(func.count(Dish.id))) == 3000

    # Original IDs preserved verbatim
    assert db_session.get(Restaurant, "R001") is not None
    assert db_session.get(Dish, "D0001") is not None
    assert db_session.get(Restaurant, "R007").description_flagged is True
    assert db_session.get(Restaurant, "R001").description_flagged is False
