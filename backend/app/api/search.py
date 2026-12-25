"""Live search suggestions (`GET /api/search/suggest`) and search history endpoints.

Why it exists: Powers Swiggy/Zomato-style instant search (Section 11.8) in
under 150ms with prefix -> contains -> trigram typo ranking, diet hiding,
allergen grey-out warnings, and per-user recent search history (last 10).
"""

from __future__ import annotations

from collections import Counter
from difflib import SequenceMatcher
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Restaurant, SearchHistory, User
from app.rules import calculate_eta_minutes, check_allergens, check_diet, is_blocked
from app.services.auth import get_current_user
from app.services.commerce import get_profile_and_point

router = APIRouter(tags=["search"])

MAX_HISTORY_PER_USER = 10


def _score_match(query_lower: str, target: str) -> tuple[int, float] | None:
    """Rank matches: 0 = prefix, 1 = contains, 2 = typo-tolerant similarity."""
    t_lower = target.lower()
    if t_lower.startswith(query_lower):
        return (0, 1.0)
    if query_lower in t_lower:
        return (1, 0.9)
    # Typo tolerance for queries >= 3 chars (matches Postgres pg_trgm semantics)
    if len(query_lower) >= 3:
        best = SequenceMatcher(None, query_lower, t_lower).ratio()
        for word in t_lower.split():
            if len(word) >= 3:
                best = max(best, SequenceMatcher(None, query_lower, word).ratio())
        if best >= 0.68:
            return (2, best)
    return None


class SearchHistoryCreate(BaseModel):
    query: str = Field(min_length=1, max_length=160)
    type: Literal["dish", "restaurant", "cuisine", "text"] = "text"


@router.post("/search/history", status_code=201)
def save_search_history(
    payload: SearchHistoryCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Save a user search and prune history to the latest 10 entries."""
    clean_q = payload.query.strip()
    existing = list(
        db.scalars(
            select(SearchHistory)
            .where(SearchHistory.user_id == user.id)
            .order_by(desc(SearchHistory.created_at))
        ).all()
    )
    # Deduplicate same query if already present
    for row in existing:
        if row.query.lower() == clean_q.lower() and row.type == payload.type:
            db.delete(row)

    entry = SearchHistory(user_id=user.id, query=clean_q, type=payload.type)
    db.add(entry)
    db.flush()

    all_rows = list(
        db.scalars(
            select(SearchHistory)
            .where(SearchHistory.user_id == user.id)
            .order_by(desc(SearchHistory.created_at))
        ).all()
    )
    for stale in all_rows[MAX_HISTORY_PER_USER:]:
        db.delete(stale)

    db.commit()
    return {"id": entry.id, "query": entry.query, "type": entry.type}


@router.get("/search/suggest")
def search_suggest(
    q: str = Query(default="", max_length=160),
    type: Literal["dish", "restaurant", "cuisine"] | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return grouped live suggestions (or recent searches + popular cuisines when empty)."""
    profile, point = get_profile_and_point(db, user.id)
    rests = list(
        db.scalars(
            select(Restaurant)
            .options(selectinload(Restaurant.dishes))
            .where(Restaurant.city == profile.city)
        ).all()
    )

    q_clean = q.strip()
    if not q_clean:
        recent_rows = list(
            db.scalars(
                select(SearchHistory)
                .where(SearchHistory.user_id == user.id)
                .order_by(desc(SearchHistory.created_at))
                .limit(MAX_HISTORY_PER_USER)
            ).all()
        )
        cuisine_counts = Counter(r.cuisine for r in rests)
        return {
            "query": "",
            "recent": [{"query": r.query, "type": r.type} for r in recent_rows],
            "popular_cuisines": [
                {"name": c, "restaurant_count": cnt} for c, cnt in cuisine_counts.most_common(8)
            ],
            "dishes": [],
            "restaurants": [],
            "cuisines": [],
        }

    q_lower = q_clean.lower()
    per_group_limit = 7 if type is not None else 3

    # 1. Cuisines
    cuisine_hits: list[tuple[tuple[int, float], dict[str, Any]]] = []
    if type in (None, "cuisine"):
        cuisine_counts = Counter(r.cuisine for r in rests)
        for cname, cnt in cuisine_counts.items():
            sc = _score_match(q_lower, cname)
            if sc is not None:
                cuisine_hits.append(
                    (
                        (sc[0], -sc[1]),
                        {"name": cname, "restaurant_count": cnt},
                    )
                )
        cuisine_hits.sort(key=lambda x: (x[0][0], x[0][1], -x[1]["restaurant_count"]))

    # 2. Restaurants
    rest_hits: list[tuple[tuple[int, float], dict[str, Any]]] = []
    if type in (None, "restaurant"):
        for r in rests:
            sc = _score_match(q_lower, r.name)
            if sc is not None:
                eta = calculate_eta_minutes(15, r.lat, r.lng, point.lat, point.lng)
                rest_hits.append(
                    (
                        (sc[0], -sc[1]),
                        {
                            "id": r.id,
                            "name": r.name,
                            "cuisine": r.cuisine,
                            "rating": r.rating,
                            "eta_minutes": eta,
                            "is_open": r.is_open,
                            "image_key": r.image_key,
                        },
                    )
                )
        rest_hits.sort(key=lambda x: (x[0][0], not x[1]["is_open"], x[0][1], -x[1]["rating"]))

    # 3. Dishes (diet clashes hidden; allergen clashes returned greyed/unsafe)
    dish_hits: list[tuple[tuple[int, float, int], dict[str, Any]]] = []
    if type in (None, "dish"):
        seen_dish_pairs: set[tuple[str, str]] = set()
        for r in rests:
            for d in r.dishes:
                if not d.is_available:
                    continue
                # Hide dishes that clash with user's diet
                if is_blocked(check_diet(profile.diet, d.veg_type, d.jain_friendly)):
                    continue
                sc = _score_match(q_lower, d.name)
                if sc is None:
                    continue
                pair = (r.id, d.name.lower())
                if pair in seen_dish_pairs:
                    continue
                seen_dish_pairs.add(pair)

                allergen_checks = check_allergens(profile.allergens or [], d.allergens)
                unsafe = is_blocked(allergen_checks)
                unsafe_reason = ""
                if unsafe:
                    blk = [c for c in allergen_checks if c.status == "blocked"]
                    if any(c.code == "ALLERGEN_UNKNOWN" for c in blk):
                        unsafe_reason = "Allergen info missing, not safe for you"
                    else:
                        names = [
                            c.code.replace("ALLERGEN_", "").lower().replace("_", " ")
                            for c in blk
                        ]
                        unsafe_reason = f"Contains {', '.join(names)}, not safe for you"

                dish_hits.append(
                    (
                        (sc[0], 1 if unsafe else 0, -sc[1]),
                        {
                            "id": d.id,
                            "name": d.name,
                            "restaurant_id": r.id,
                            "restaurant_name": r.name,
                            "restaurant_is_open": r.is_open,
                            "price": d.price,
                            "veg_type": d.veg_type,
                            "image_key": d.image_key,
                            "unsafe": unsafe,
                            "unsafe_reason": unsafe_reason,
                        },
                    )
                )
        dish_hits.sort(
            key=lambda x: (x[0][0], x[0][1], not x[1]["restaurant_is_open"], x[0][2], x[1]["price"])
        )

    return {
        "query": q_clean,
        "recent": [],
        "popular_cuisines": [],
        "dishes": [item for _, item in dish_hits[:per_group_limit]],
        "restaurants": [item for _, item in rest_hits[:per_group_limit]],
        "cuisines": [item for _, item in cuisine_hits[:per_group_limit]],
    }
