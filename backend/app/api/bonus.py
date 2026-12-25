"""Bonus REST endpoints: time-of-day suggestions and shared-link group orders.

Why it exists: Powers Phase 8 bonus features — personalised IST meal-time
recommendations (every dish filtered through `backend/app/rules/`) and
collaborative group orders where friends add items via a shared `/group/<code>`
link before the host merges into their cart and checks out safely.
"""

from __future__ import annotations

import secrets
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Dish, GroupOrder, GroupOrderItem, Profile, Restaurant, User
from app.rules import (
    check_dish_availability,
    check_dish_for_user,
    check_restaurant_open,
    is_blocked,
)
from app.services.auth import get_current_user
from app.services.commerce import (
    RuleBlockedError,
    get_cart_view,
    get_profile_and_point,
    update_cart_item,
)

router = APIRouter(tags=["bonus"])

IST_OFFSET = timedelta(hours=5, minutes=30)

MEAL_SLOTS: tuple[tuple[range, str, str, tuple[str, ...]], ...] = (
    (range(6, 11), "breakfast", "Good morning! Breakfast picks", ("South Indian", "Healthy")),
    (
        range(11, 16),
        "lunch",
        "Midday lunch favourites",
        ("North Indian", "Biryani", "South Indian"),
    ),
    (range(16, 19), "snacks", "Evening chai-time snacks", ("Street Food", "Desserts")),
    (range(19, 23), "dinner", "Tonight's dinner picks", ("North Indian", "Biryani", "Chinese")),
)


def _meal_slot_for_hour(hour_ist: int) -> tuple[str, str, tuple[str, ...]]:
    for hrs, slot, headline, cuisines in MEAL_SLOTS:
        if hour_ist in hrs:
            return slot, headline, cuisines
    return "late_night", "Late-night cravings", ("Biryani", "Chinese", "Desserts")


@router.get("/me/suggestions")
def get_time_of_day_suggestions(
    hour_ist: int | None = Query(default=None, ge=0, le=23, description="IST hour override"),
    veg: bool = Query(default=False, description="Filter suggestions to vegetarian dishes only"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return safe, open-restaurant dish picks tailored to the current IST meal slot."""
    now_ist = datetime.now(UTC) + IST_OFFSET
    hr = hour_ist if hour_ist is not None else now_ist.hour
    slot, headline, preferred_cuisines = _meal_slot_for_hour(hr)

    profile, _ = get_profile_and_point(db, user.id)
    rests = list(
        db.scalars(
            select(Restaurant)
            .options(selectinload(Restaurant.dishes))
            .where(Restaurant.city == profile.city, Restaurant.is_open.is_(True))
        ).all()
    )

    preferred_lower = {c.lower() for c in preferred_cuisines}
    picks: list[dict[str, Any]] = []

    for rest in sorted(
        rests, key=lambda r: (r.cuisine.lower() not in preferred_lower, -r.rating)
    ):
        for dish in sorted(rest.dishes, key=lambda d: (-d.rating, d.price)):
            if not dish.is_available:
                continue
            if veg and dish.veg_type != "veg":
                continue
            checks = check_dish_for_user(
                diet=profile.diet,
                user_allergens=profile.allergens or [],
                dish_veg_type=dish.veg_type,
                dish_jain_friendly=dish.jain_friendly,
                dish_allergens=dish.allergens,
            )
            if is_blocked(checks):
                continue
            picks.append(
                {
                    "dish_id": dish.id,
                    "dish_name": dish.name,
                    "price": dish.price,
                    "veg_type": dish.veg_type,
                    "spice_level": dish.spice_level,
                    "image_key": dish.image_key,
                    "restaurant_id": rest.id,
                    "restaurant_name": rest.name,
                    "cuisine": rest.cuisine,
                }
            )
            break
        if len(picks) >= 6:
            break

    return {
        "slot": slot,
        "headline": headline,
        "city": profile.city,
        "suggestions": picks,
    }


# --- Shared-Link Group Orders ---


class GroupCreateRequest(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=16)
    title: str = Field(default="Team Lunch", min_length=1, max_length=120)


class GroupAddItemRequest(BaseModel):
    participant_name: str = Field(min_length=1, max_length=80)
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=10)


def _serialize_group(db: Session, group: GroupOrder) -> dict[str, Any]:
    rest = db.scalar(
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(Restaurant.id == group.restaurant_id)
    )
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    host_profile = db.get(Profile, group.host_user_id)
    diet = host_profile.diet if host_profile else "nonveg"
    allergens = list(host_profile.allergens or []) if host_profile else []

    safe_menu: list[dict[str, Any]] = []
    for d in sorted(rest.dishes, key=lambda x: (-x.rating, x.price)):
        if not d.is_available:
            continue
        checks = check_dish_for_user(
            diet=diet,
            user_allergens=allergens,
            dish_veg_type=d.veg_type,
            dish_jain_friendly=d.jain_friendly,
            dish_allergens=d.allergens,
        )
        if not is_blocked(checks):
            safe_menu.append(
                {
                    "id": d.id,
                    "name": d.name,
                    "price": d.price,
                    "veg_type": d.veg_type,
                    "spice_level": d.spice_level,
                    "image_key": d.image_key,
                }
            )

    items_out: list[dict[str, Any]] = []
    total = 0
    for gi in group.items:
        dish = db.get(Dish, gi.dish_id)
        if dish is None:
            continue
        line_total = dish.price * gi.quantity
        total += line_total
        items_out.append(
            {
                "id": gi.id,
                "participant_name": gi.participant_name,
                "dish_id": dish.id,
                "dish_name": dish.name,
                "quantity": gi.quantity,
                "unit_price": dish.price,
                "line_total": line_total,
            }
        )

    return {
        "code": group.code,
        "title": group.title,
        "is_closed": group.is_closed,
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "is_open": rest.is_open,
            "image_key": rest.image_key,
        },
        "host_rules": {"diet": diet, "allergens": allergens},
        "items": items_out,
        "item_total": total,
        "safe_menu": safe_menu[:25],
    }


@router.post("/groups", status_code=201)
def create_group_order(
    payload: GroupCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rest = db.get(Restaurant, payload.restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    if is_blocked(check_restaurant_open(rest.is_open, rest.name)):
        raise HTTPException(status_code=400, detail=f"{rest.name} is currently closed.")

    code = secrets.token_hex(4).upper()
    group = GroupOrder(
        code=code,
        host_user_id=user.id,
        restaurant_id=rest.id,
        title=payload.title.strip(),
    )
    db.add(group)
    db.commit()
    return _serialize_group(db, group)


@router.get("/groups/{code}")
def get_group_order(code: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    group = db.scalar(
        select(GroupOrder)
        .options(selectinload(GroupOrder.items))
        .where(GroupOrder.code == code.upper())
    )
    if group is None:
        raise HTTPException(status_code=404, detail="Group order not found.")
    return _serialize_group(db, group)


@router.post("/groups/{code}/items", status_code=201)
def add_group_order_item(
    code: str,
    payload: GroupAddItemRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Allow a friend with the shared link to add a dish (enforcing host's safety rules)."""
    group = db.scalar(
        select(GroupOrder)
        .options(selectinload(GroupOrder.items))
        .where(GroupOrder.code == code.upper())
    )
    if group is None or group.is_closed:
        raise HTTPException(status_code=404, detail="Group order not found or already closed.")

    rest = db.get(Restaurant, group.restaurant_id)
    dish = db.get(Dish, payload.dish_id)
    if rest is None or dish is None:
        raise HTTPException(status_code=404, detail="Dish not found.")

    avail = check_dish_availability(
        exists=True,
        is_available=dish.is_available,
        matches_cart_restaurant=(dish.restaurant_id == rest.id),
        quantity=payload.quantity,
    )
    open_chk = check_restaurant_open(rest.is_open, rest.name)
    host_profile = db.get(Profile, group.host_user_id)
    safety_chk = check_dish_for_user(
        diet=host_profile.diet if host_profile else "nonveg",
        user_allergens=list(host_profile.allergens or []) if host_profile else [],
        dish_veg_type=dish.veg_type,
        dish_jain_friendly=dish.jain_friendly,
        dish_allergens=dish.allergens,
    )
    all_checks = avail + open_chk + safety_chk
    if is_blocked(all_checks):
        blocker = next(c for c in all_checks if c.status == "blocked")
        raise HTTPException(status_code=400, detail=blocker.detail)

    item = GroupOrderItem(
        group_code=group.code,
        participant_name=payload.participant_name.strip(),
        dish_id=dish.id,
        quantity=payload.quantity,
    )
    db.add(item)
    db.commit()
    db.refresh(group)
    return _serialize_group(db, group)


@router.post("/groups/{code}/merge")
def merge_group_into_host_cart(
    code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Host merges all friends' items into their active cart for standard preview + checkout."""
    group = db.scalar(
        select(GroupOrder)
        .options(selectinload(GroupOrder.items))
        .where(GroupOrder.code == code.upper(), GroupOrder.host_user_id == user.id)
    )
    if group is None:
        raise HTTPException(status_code=404, detail="Group order not found for this host.")
    if not group.items:
        raise HTTPException(status_code=400, detail="No items in group order yet.")

    qty_by_dish: Counter[str] = Counter()
    for gi in group.items:
        qty_by_dish[gi.dish_id] += gi.quantity

    first = True
    try:
        for dish_id, qty in qty_by_dish.items():
            update_cart_item(db, user.id, dish_id, min(qty, 10), clear_existing=first)
            first = False
    except RuleBlockedError as err:
        raise HTTPException(status_code=err.status_code, detail=err.message) from err

    group.is_closed = True
    db.commit()
    return get_cart_view(db, user.id)
