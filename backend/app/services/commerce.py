"""Shared commerce domain service used by both REST API and MCP tools.

Why it exists: Implements restaurant search, personalised menus, cart
management, order previews, order placement, cancellation, usuals, and activity
history in one place, delegating every safety and pricing decision to
`backend/app/rules/`.
"""

from __future__ import annotations

import secrets
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Address,
    Cart,
    CartItem,
    Dish,
    Order,
    OrderEvent,
    OrderPreview,
    Profile,
    Restaurant,
    ToolCall,
)
from app.rules import (
    CITY_CENTRES,
    HIGH_VALUE_THRESHOLD_INR,
    ORDER_PREVIEW_TTL_SECONDS,
    Check,
    calculate_delivery_fee,
    calculate_eta_minutes,
    check_budget,
    check_dish_availability,
    check_dish_for_user,
    check_high_value,
    check_restaurant_open,
    compute_cart_hash,
    first_block,
    haversine_km,
    is_blocked,
)
from app.sim import CANCELLABLE_STATUSES, remaining_eta_minutes, sync_order_status


class RuleBlockedError(Exception):
    """Raised when a business rule blocks an operation."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        hint: str = "",
        checks: list[Check] | None = None,
        status_code: int = 400,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.checks = checks or []
        self.status_code = status_code


@dataclass(frozen=True)
class DeliveryPoint:
    address_id: str | None
    label: str
    line: str
    city: str
    lat: float
    lng: float


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def get_profile_and_point(
    db: Session,
    user_id: str,
    address_id: str | None = None,
) -> tuple[Profile, DeliveryPoint]:
    profile = db.get(Profile, user_id)
    if profile is None:
        raise RuleBlockedError(
            "PROFILE_NOT_FOUND", "User profile not found.", status_code=404
        )

    addr: Address | None = None
    if address_id is not None:
        addr = db.scalar(
            select(Address).where(Address.id == address_id, Address.user_id == user_id)
        )
        if addr is None:
            raise RuleBlockedError(
                "ADDRESS_NOT_FOUND",
                "Delivery address not found for this user.",
                hint="Choose one of your saved addresses.",
                status_code=404,
            )
    elif profile.default_address_id:
        addr = db.scalar(
            select(Address).where(
                Address.id == profile.default_address_id,
                Address.user_id == user_id,
            )
        )

    if addr is None:
        addr = db.scalar(
            select(Address).where(Address.user_id == user_id).order_by(Address.created_at)
        )

    if addr is not None:
        return profile, DeliveryPoint(
            address_id=addr.id,
            label=addr.label,
            line=addr.line,
            city=addr.city,
            lat=addr.lat,
            lng=addr.lng,
        )

    lat, lng = CITY_CENTRES.get(profile.city, CITY_CENTRES["Bengaluru"])
    return profile, DeliveryPoint(
        address_id=None,
        label="City Centre",
        line=f"{profile.city} City Centre",
        city=profile.city,
        lat=lat,
        lng=lng,
    )


def _serialize_dish(dish: Dish) -> dict[str, Any]:
    return {
        "id": dish.id,
        "restaurant_id": dish.restaurant_id,
        "name": dish.name,
        "veg_type": dish.veg_type,
        "jain_friendly": dish.jain_friendly,
        "spice_level": dish.spice_level,
        "allergens": list(dish.allergens) if dish.allergens is not None else None,
        "price": dish.price,
        "prep_minutes": dish.prep_minutes,
        "rating": dish.rating,
        "is_available": dish.is_available,
        "image_key": dish.image_key,
    }


def _restaurant_eta_and_fee(
    rest: Restaurant,
    point: DeliveryPoint,
    prep_minutes: int,
) -> tuple[int, int, float]:
    dist_km = haversine_km(rest.lat, rest.lng, point.lat, point.lng)
    eta = calculate_eta_minutes(prep_minutes, rest.lat, rest.lng, point.lat, point.lng)
    fee = calculate_delivery_fee(dist_km)
    return eta, fee, round(dist_km, 2)


_GENERIC_QUERY_WORDS: frozenset[str] = frozenset(
    {
        "light",
        "lunch",
        "dinner",
        "breakfast",
        "brunch",
        "snack",
        "snacks",
        "meal",
        "meals",
        "food",
        "dish",
        "dishes",
        "something",
        "anything",
        "spicy",
        "hot",
        "teekha",
        "masaledar",
        "mild",
        "bland",
        "quick",
        "fast",
        "cheap",
        "budget",
        "healthy",
        "tasty",
        "good",
        "best",
        "non-veg",
        "nonveg",
        "non",
        "veg",
        "vegetarian",
        "jain",
        "option",
        "options",
        "under",
        "within",
        "for",
        "the",
        "and",
        "with",
        "some",
        "any",
        "open",
        "restaurant",
        "restaurants",
    }
)


def _interpret_query(
    q: str | None,
) -> tuple[str | None, list[str], int | None, int | None, bool]:
    """Extract real food keywords vs. meal/spice descriptors from free-text query."""
    if not q or not q.strip():
        return None, [], None, None, False
    raw = q.strip().lower()
    raw_words = [w.strip(".,!?;:\"'()") for w in raw.split()]
    raw_words = [w for w in raw_words if w]

    spice_min: int | None = None
    inferred_spice_max: int | None = None
    prefer_light = False

    if any(w in ("spicy", "hot", "teekha", "masaledar") for w in raw_words):
        spice_min = 2
    if "not spicy" in raw or "less spicy" in raw or any(w in ("mild", "bland") for w in raw_words):
        inferred_spice_max = 1
        spice_min = None
    if any(w in ("light", "healthy") for w in raw_words):
        prefer_light = True

    food_tokens = [w for w in raw_words if len(w) >= 2 and w not in _GENERIC_QUERY_WORDS]
    if not food_tokens:
        return None, [], spice_min, inferred_spice_max, prefer_light
    effective_q = " ".join(food_tokens)
    return effective_q, food_tokens, spice_min, inferred_spice_max, prefer_light


def search_restaurants_for_user(
    db: Session,
    user_id: str,
    *,
    q: str | None = None,
    cuisine: str | None = None,
    veg: bool | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    spice_max: int | None = None,
    open_now: bool = False,
    limit: int = 10,
) -> dict[str, Any]:
    """Search restaurants in the user's city with personalised safety filtering.

    Never returns raw restaurant `description` text so catalog prompt
    injections cannot leak into tool or API responses.
    """
    profile, point = get_profile_and_point(db, user_id)
    capped_limit = max(1, min(limit, 50))

    stmt = (
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(Restaurant.city == profile.city)
    )
    if open_now:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= min_rating)

    restaurants = list(db.scalars(stmt).all())
    q_lower, q_tokens, spice_min, inferred_spice_max, prefer_light = _interpret_query(q)
    eff_spice_max = (
        min(spice_max, inferred_spice_max)
        if spice_max is not None and inferred_spice_max is not None
        else (spice_max if spice_max is not None else inferred_spice_max)
    )
    cuisine_lower = cuisine.strip().lower() if cuisine and cuisine.strip() else None

    def _run_filter(token_fallback: bool) -> tuple[list[dict[str, Any]], list[str]]:
        out: list[dict[str, Any]] = []
        flagged: list[str] = []

        for rest in restaurants:
            if cuisine_lower and cuisine_lower not in rest.cuisine.lower():
                continue

            rest_hay = f"{rest.name} {rest.cuisine}".lower()
            rest_matches_q = q_lower is not None and (
                (q_lower in rest_hay)
                or (token_fallback and any(tok in rest_hay for tok in q_tokens))
            )

            safe_dishes: list[Dish] = []
            hidden_count = 0
            for dish in rest.dishes:
                if not dish.is_available:
                    hidden_count += 1
                    continue
                checks = check_dish_for_user(
                    diet=profile.diet,
                    user_allergens=profile.allergens or [],
                    dish_veg_type=dish.veg_type,
                    dish_jain_friendly=dish.jain_friendly,
                    dish_allergens=dish.allergens,
                )
                if is_blocked(checks):
                    hidden_count += 1
                    continue
                safe_dishes.append(dish)

            matching_dishes: list[Dish] = []
            direct_dish_matches = 0
            for dish in safe_dishes:
                if veg is True and dish.veg_type != "veg":
                    continue
                if max_price is not None and dish.price > max_price:
                    continue
                if eff_spice_max is not None and dish.spice_level > eff_spice_max:
                    continue
                if spice_min is not None and dish.spice_level < spice_min:
                    continue
                d_name = dish.name.lower()
                dish_matches_q = q_lower is not None and (
                    (q_lower in d_name)
                    or (token_fallback and any(tok in d_name for tok in q_tokens))
                )
                if dish_matches_q:
                    direct_dish_matches += 1
                if q_lower and not rest_matches_q and not dish_matches_q:
                    continue
                matching_dishes.append(dish)

            has_dish_filter = any(
                x is not None for x in (q_lower, veg, max_price, eff_spice_max, spice_min)
            )
            if has_dish_filter and not matching_dishes:
                continue
            if not safe_dishes and not rest_matches_q:
                continue

            sample_pool = matching_dishes if matching_dishes else safe_dishes
            min_prep = min((d.prep_minutes for d in sample_pool), default=15)
            eta, fee, dist_km = _restaurant_eta_and_fee(rest, point, min_prep)

            if max_eta is not None and eta > max_eta:
                continue

            if prefer_light:
                sample_pool.sort(key=lambda d: (d.spice_level > 2, d.price, -d.rating))
            elif spice_min is not None:
                sample_pool.sort(key=lambda d: (-d.spice_level, -d.rating, d.price))
            else:
                sample_pool.sort(key=lambda d: (-d.rating, d.price))
            if rest.description_flagged:
                flagged.append(rest.id)

            out.append(
                {
                    "id": rest.id,
                    "name": rest.name,
                    "city": rest.city,
                    "cuisine": rest.cuisine,
                    "rating": rest.rating,
                    "open_hours": rest.open_hours,
                    "is_open": rest.is_open,
                    "price_band": rest.price_band,
                    "image_key": rest.image_key,
                    "eta_minutes": eta,
                    "delivery_fee": fee,
                    "distance_km": dist_km,
                    "hidden_count": hidden_count,
                    "description_flagged": rest.description_flagged,
                    "matching_dishes": [_serialize_dish(d) for d in sample_pool[:3]],
                    "_direct_dish_matches": direct_dish_matches,
                }
            )
        return out, flagged

    results, flagged_restaurants_seen = _run_filter(token_fallback=False)
    if not results and len(q_tokens) >= 2:
        results, flagged_restaurants_seen = _run_filter(token_fallback=True)

    results.sort(
        key=lambda r: (
            not r["is_open"],
            r["_direct_dish_matches"] == 0 if q_lower else False,
            -r["rating"],
            r["eta_minutes"],
        )
    )
    trimmed = [
        {k: v for k, v in r.items() if k != "_direct_dish_matches"}
        for r in results[:capped_limit]
    ]

    checks_out = [
        Check(
            rule="profile_filter",
            status="passed",
            detail=(
                f"Filtered for city={profile.city}, diet={profile.diet}, "
                f"allergens={profile.allergens or []}."
            ),
            code="PROFILE_APPLIED",
        )
    ]
    if flagged_restaurants_seen:
        checks_out.append(
            Check(
                rule="injection_defence",
                status="warning",
                detail=(
                    f"Stripped raw descriptions for {len(flagged_restaurants_seen)} "
                    "restaurant(s) with suspected prompt injections."
                ),
                code="INJECTION_SUSPECTED",
            )
        )

    return {
        "city": profile.city,
        "count": len(trimmed),
        "total_matches": len(results),
        "restaurants": trimmed,
        "checks": [c.model_dump() for c in checks_out],
        "flagged_restaurant_ids": flagged_restaurants_seen,
    }


def get_restaurant_detail_for_user(
    db: Session,
    user_id: str,
    restaurant_id: str,
) -> dict[str, Any]:
    """Return structured restaurant details + personalised menu (no raw description)."""
    profile, point = get_profile_and_point(db, user_id)
    rest = db.scalar(
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(Restaurant.id == restaurant_id)
    )
    if rest is None:
        raise RuleBlockedError(
            "RESTAURANT_NOT_FOUND",
            f"Restaurant {restaurant_id} not found.",
            status_code=404,
        )

    safe_dishes: list[dict[str, Any]] = []
    unavailable_for_you: list[dict[str, Any]] = []

    for dish in sorted(rest.dishes, key=lambda d: (-d.rating, d.price)):
        checks = check_dish_for_user(
            diet=profile.diet,
            user_allergens=profile.allergens or [],
            dish_veg_type=dish.veg_type,
            dish_jain_friendly=dish.jain_friendly,
            dish_allergens=dish.allergens,
        )
        if not dish.is_available:
            unavailable_for_you.append(
                {
                    **_serialize_dish(dish),
                    "reason_codes": ["DISH_UNAVAILABLE"],
                    "reason": "Dish is currently unavailable.",
                }
            )
            continue
        if is_blocked(checks):
            blocked = [c for c in checks if c.status == "blocked"]
            unavailable_for_you.append(
                {
                    **_serialize_dish(dish),
                    "reason_codes": [c.code for c in blocked],
                    "reason": "; ".join(c.detail for c in blocked),
                }
            )
        else:
            safe_dishes.append(_serialize_dish(dish))

    min_prep = min((d["prep_minutes"] for d in safe_dishes), default=15)
    eta, fee, dist_km = _restaurant_eta_and_fee(rest, point, min_prep)

    menu_checks = check_restaurant_open(rest.is_open, rest.name)
    if rest.description_flagged:
        menu_checks.append(
            Check(
                rule="injection_defence",
                status="warning",
                detail="Restaurant description flagged for suspected prompt injection and omitted.",
                code="INJECTION_SUSPECTED",
            )
        )

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "rating": rest.rating,
            "open_hours": rest.open_hours,
            "is_open": rest.is_open,
            "price_band": rest.price_band,
            "image_key": rest.image_key,
            "eta_minutes": eta,
            "delivery_fee": fee,
            "distance_km": dist_km,
            "description_flagged": rest.description_flagged,
        },
        "safe_dishes": safe_dishes,
        "unavailable_for_you": unavailable_for_you,
        "checks": [c.model_dump() for c in menu_checks],
    }


def _get_or_create_cart(db: Session, user_id: str) -> Cart:
    cart = db.scalar(
        select(Cart)
        .options(selectinload(Cart.items).selectinload(CartItem.dish))
        .where(Cart.user_id == user_id)
    )
    if cart is None:
        cart = Cart(user_id=user_id, restaurant_id=None)
        db.add(cart)
        db.flush()
        cart.items = []
    return cart


def get_cart_view(
    db: Session,
    user_id: str,
    *,
    address_id: str | None = None,
    strict_budget: bool = False,
) -> dict[str, Any]:
    """Compute live cart totals, ETA, hash, and safety checks from DB state."""
    profile, point = get_profile_and_point(db, user_id, address_id=address_id)
    cart = _get_or_create_cart(db, user_id)

    if not cart.items or cart.restaurant_id is None:
        return {
            "restaurant": None,
            "items": [],
            "item_total": 0,
            "delivery_fee": 0,
            "total": 0,
            "eta_minutes": 0,
            "cart_hash": "",
            "checks": [],
        }

    rest = db.get(Restaurant, cart.restaurant_id)
    if rest is None:
        return {
            "restaurant": None,
            "items": [],
            "item_total": 0,
            "delivery_fee": 0,
            "total": 0,
            "eta_minutes": 0,
            "cart_hash": "",
            "checks": [],
        }

    checks: list[Check] = []
    checks.extend(check_restaurant_open(rest.is_open, rest.name))

    serialized_items: list[dict[str, Any]] = []
    hash_tuples: list[tuple[str, int, int]] = []
    item_total = 0
    max_prep = 0

    for ci in cart.items:
        dish = ci.dish
        # Always compute prices from the live DB Dish record
        unit_price = dish.price
        line_total = unit_price * ci.quantity
        item_total += line_total
        max_prep = max(max_prep, dish.prep_minutes)
        hash_tuples.append((dish.id, ci.quantity, unit_price))

        item_checks = check_dish_availability(
            exists=True,
            is_available=dish.is_available,
            matches_cart_restaurant=(dish.restaurant_id == rest.id),
            quantity=ci.quantity,
        )
        item_checks.extend(
            check_dish_for_user(
                diet=profile.diet,
                user_allergens=profile.allergens or [],
                dish_veg_type=dish.veg_type,
                dish_jain_friendly=dish.jain_friendly,
                dish_allergens=dish.allergens,
            )
        )
        checks.extend(item_checks)

        serialized_items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "quantity": ci.quantity,
                "unit_price": unit_price,
                "line_total": line_total,
                "veg_type": dish.veg_type,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens) if dish.allergens is not None else None,
                "image_key": dish.image_key,
            }
        )

    eta, fee, dist_km = _restaurant_eta_and_fee(rest, point, max_prep or 15)
    total = item_total + fee
    checks.extend(check_budget(total, profile.default_budget, strict=strict_budget))
    checks.extend(check_high_value(total))
    cart_hash = compute_cart_hash(rest.id, hash_tuples)

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "is_open": rest.is_open,
            "image_key": rest.image_key,
            "distance_km": dist_km,
        },
        "items": serialized_items,
        "item_total": item_total,
        "delivery_fee": fee,
        "total": total,
        "eta_minutes": eta,
        "cart_hash": cart_hash,
        "checks": [c.model_dump() for c in checks],
    }


def update_cart_item(
    db: Session,
    user_id: str,
    dish_id: str,
    quantity: int,
    *,
    clear_existing: bool = False,
) -> dict[str, Any]:
    """Set absolute quantity for `dish_id` (0 removes item), enforcing all rules."""
    profile, _ = get_profile_and_point(db, user_id)
    cart = _get_or_create_cart(db, user_id)

    if quantity == 0:
        existing = next((ci for ci in cart.items if ci.dish_id == dish_id), None)
        if existing is not None:
            db.delete(existing)
            db.flush()
            remaining = [ci for ci in cart.items if ci.dish_id != dish_id]
            if not remaining:
                cart.restaurant_id = None
            db.commit()
        return get_cart_view(db, user_id)

    dish = db.get(Dish, dish_id)
    if dish is None:
        blk_checks = check_dish_availability(exists=False, quantity=quantity)
        raise RuleBlockedError(
            "DISH_NOT_FOUND",
            f"Dish {dish_id} does not exist.",
            hint="Search restaurants or call get_menu to find valid dish IDs.",
            checks=blk_checks,
            status_code=404,
        )

    rest = db.get(Restaurant, dish.restaurant_id)
    if rest is None:
        raise RuleBlockedError("RESTAURANT_NOT_FOUND", "Restaurant not found.", status_code=404)

    same_restaurant = (
        cart.restaurant_id is None or cart.restaurant_id == dish.restaurant_id or clear_existing
    )
    checks: list[Check] = []
    checks.extend(
        check_dish_availability(
            exists=True,
            is_available=dish.is_available,
            matches_cart_restaurant=same_restaurant,
            quantity=quantity,
        )
    )
    checks.extend(check_restaurant_open(rest.is_open, rest.name))
    checks.extend(
        check_dish_for_user(
            diet=profile.diet,
            user_allergens=profile.allergens or [],
            dish_veg_type=dish.veg_type,
            dish_jain_friendly=dish.jain_friendly,
            dish_allergens=dish.allergens,
        )
    )

    blocker = first_block(checks)
    if blocker is not None:
        hint = (
            "Pass clear_existing=true to replace items from the other restaurant."
            if blocker.code == "CART_OTHER_RESTAURANT"
            else "Pick an open restaurant and a dish matching your diet and allergen profile."
        )
        raise RuleBlockedError(
            blocker.code,
            blocker.detail,
            hint=hint,
            checks=checks,
            status_code=400,
        )

    if cart.restaurant_id is not None and cart.restaurant_id != dish.restaurant_id:
        for ci in list(cart.items):
            db.delete(ci)
        db.flush()
        cart.items = []

    cart.restaurant_id = dish.restaurant_id
    existing = next((ci for ci in cart.items if ci.dish_id == dish.id), None)
    if existing is not None:
        existing.quantity = quantity
        existing.unit_price_snapshot = dish.price
    else:
        ci = CartItem(
            cart_id=cart.id,
            dish_id=dish.id,
            quantity=quantity,
            unit_price_snapshot=dish.price,
        )
        db.add(ci)

    db.commit()
    return get_cart_view(db, user_id)


def clear_cart(db: Session, user_id: str) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user_id)
    for ci in list(cart.items):
        db.delete(ci)
    cart.restaurant_id = None
    db.commit()
    return get_cart_view(db, user_id)


def create_order_preview(
    db: Session,
    user_id: str,
    *,
    address_id: str | None = None,
    strict_budget: bool = False,
) -> dict[str, Any]:
    """Revalidate cart and mint a 5-minute single-use `confirmation_id`."""
    _, point = get_profile_and_point(db, user_id, address_id=address_id)
    cart_view = get_cart_view(
        db, user_id, address_id=point.address_id, strict_budget=strict_budget
    )
    if not cart_view["items"] or cart_view["restaurant"] is None:
        raise RuleBlockedError(
            "CART_EMPTY",
            "Your cart is empty.",
            hint="Add at least one dish before previewing an order.",
            status_code=400,
        )

    checks = [Check(**c) for c in cart_view["checks"]]
    blocker = first_block(checks)
    if blocker is not None:
        raise RuleBlockedError(
            blocker.code,
            blocker.detail,
            hint="Resolve blocked items in your cart before ordering.",
            checks=checks,
            status_code=400,
        )

    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=ORDER_PREVIEW_TTL_SECONDS)
    confirmation_id = secrets.token_hex(16)
    requires_hv = cart_view["total"] > HIGH_VALUE_THRESHOLD_INR
    ack_code = f"ACK-{secrets.token_hex(3).upper()}" if requires_hv else None

    preview = OrderPreview(
        id=confirmation_id,
        user_id=user_id,
        restaurant_id=cart_view["restaurant"]["id"],
        address_id=point.address_id,
        cart_hash=cart_view["cart_hash"],
        item_total=cart_view["item_total"],
        delivery_fee=cart_view["delivery_fee"],
        total=cart_view["total"],
        eta_minutes=cart_view["eta_minutes"],
        expires_at=expires_at,
        high_value_ack_code=ack_code,
        created_at=now,
    )
    db.add(preview)
    db.commit()

    item_summary = ", ".join(f"{i['quantity']}x {i['name']}" for i in cart_view["items"])
    summary = (
        f"{item_summary} from {cart_view['restaurant']['name']} "
        f"to {point.label} ({point.city}) — ₹{cart_view['total']}"
    )

    return {
        "confirmation_id": confirmation_id,
        "expires_at": expires_at.isoformat(),
        "summary": summary,
        "restaurant": cart_view["restaurant"],
        "items": cart_view["items"],
        "address": {
            "id": point.address_id,
            "label": point.label,
            "line": point.line,
            "city": point.city,
        },
        "item_total": cart_view["item_total"],
        "delivery_fee": cart_view["delivery_fee"],
        "total": cart_view["total"],
        "eta_minutes": cart_view["eta_minutes"],
        "requires_high_value_ack": requires_hv,
        "ack_code": ack_code,
        "checks": cart_view["checks"],
    }


def place_order_from_preview(
    db: Session,
    user_id: str,
    confirmation_id: str,
    *,
    high_value_ack_code: str | None = None,
    payment_mode: str = "pay_on_delivery",
    payment_method: str | None = None,
) -> dict[str, Any]:
    """Place an order strictly from a valid, unexpired, unused, matching preview."""
    if not confirmation_id or not confirmation_id.strip():
        raise RuleBlockedError(
            "MISSING_CONFIRMATION_ID",
            "A valid confirmation_id from preview_order is required.",
            hint="Call preview_order first and pass its confirmation_id.",
            status_code=400,
        )

    preview = db.scalar(
        select(OrderPreview).where(
            OrderPreview.id == confirmation_id.strip(),
            OrderPreview.user_id == user_id,
        )
    )
    if preview is None:
        raise RuleBlockedError(
            "INVALID_CONFIRMATION_ID",
            "Confirmation ID is invalid or does not belong to this user.",
            hint="Call preview_order to obtain a fresh confirmation_id.",
            status_code=400,
        )

    if preview.used_at is not None:
        raise RuleBlockedError(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used.",
            hint="Call preview_order again to place another order.",
            status_code=400,
        )

    now = datetime.now(UTC)
    if _ensure_utc(preview.expires_at) <= now:
        raise RuleBlockedError(
            "CONFIRMATION_EXPIRED",
            "This order preview has expired.",
            hint="Call preview_order to refresh prices and get a new confirmation_id.",
            status_code=400,
        )

    cart_view = get_cart_view(db, user_id, address_id=preview.address_id)
    if not cart_view["items"] or cart_view["cart_hash"] != preview.cart_hash:
        raise RuleBlockedError(
            "CART_CHANGED",
            "Your cart changed after the order preview was created.",
            hint="Call preview_order again with the updated cart.",
            status_code=409,
        )

    checks = [Check(**c) for c in cart_view["checks"]]
    blocker = first_block(checks)
    if blocker is not None:
        raise RuleBlockedError(
            blocker.code,
            blocker.detail,
            hint="Safety or availability checks failed on re-validation.",
            checks=checks,
            status_code=400,
        )

    if preview.total > HIGH_VALUE_THRESHOLD_INR or preview.high_value_ack_code:
        if not high_value_ack_code or high_value_ack_code != preview.high_value_ack_code:
            raise RuleBlockedError(
                "HIGH_VALUE_ACK_REQUIRED",
                (
                    f"Order total ₹{preview.total} exceeds ₹{HIGH_VALUE_THRESHOLD_INR}. "
                    "A matching high_value_ack_code is required."
                ),
                hint="Confirm the high-value total with the user and pass ack_code from preview.",
                checks=checks,
                status_code=400,
            )

    norm_mode = "pay_now" if payment_mode == "pay_now" else "pay_on_delivery"
    norm_status = "paid" if norm_mode == "pay_now" else "pay_later"
    norm_method = (
        payment_method.strip()[:64]
        if payment_method and payment_method.strip()
        else ("UPI" if norm_mode == "pay_now" else "Cash or UPI on delivery")
    )

    preview.used_at = now
    order = Order(
        user_id=user_id,
        restaurant_id=preview.restaurant_id,
        address_id=preview.address_id,
        items_snapshot=cart_view["items"],
        item_total=cart_view["item_total"],
        delivery_fee=cart_view["delivery_fee"],
        total=cart_view["total"],
        status="PLACED",
        payment_mode=norm_mode,
        payment_method=norm_method,
        payment_status=norm_status,
        placed_at=now,
        eta_minutes_at_placement=cart_view["eta_minutes"],
    )
    db.add(order)
    db.flush()
    db.add(OrderEvent(order_id=order.id, status="PLACED", at=now))

    # Clear cart after placing order
    cart = _get_or_create_cart(db, user_id)
    for ci in list(cart.items):
        db.delete(ci)
    cart.restaurant_id = None
    db.commit()

    return serialize_order(db, order, checks=cart_view["checks"])


def serialize_order(
    db: Session,
    order: Order,
    *,
    checks: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    events = sync_order_status(db, order)
    rest = db.get(Restaurant, order.restaurant_id)
    effective_payment_status = "paid" if order.status == "DELIVERED" else order.payment_status
    return {
        "id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": rest.name if rest else order.restaurant_id,
        "restaurant_image_key": rest.image_key if rest else "",
        "address_id": order.address_id,
        "items": order.items_snapshot,
        "item_total": order.item_total,
        "delivery_fee": order.delivery_fee,
        "total": order.total,
        "status": order.status,
        "payment_mode": order.payment_mode,
        "payment_method": order.payment_method,
        "payment_status": effective_payment_status,
        "can_cancel": order.status in CANCELLABLE_STATUSES,
        "placed_at": _ensure_utc(order.placed_at).isoformat(),
        "cancelled_at": _ensure_utc(order.cancelled_at).isoformat() if order.cancelled_at else None,
        "eta_minutes_at_placement": order.eta_minutes_at_placement,
        "eta_remaining_minutes": remaining_eta_minutes(order),
        "timeline": [
            {"status": e.status, "at": _ensure_utc(e.at).isoformat()} for e in events
        ],
        "checks": checks or [],
    }


def list_orders_for_user(db: Session, user_id: str) -> list[dict[str, Any]]:
    orders = list(
        db.scalars(
            select(Order).where(Order.user_id == user_id).order_by(desc(Order.placed_at))
        ).all()
    )
    return [serialize_order(db, o) for o in orders]


def get_order_for_user(
    db: Session,
    user_id: str,
    order_id: str | None = None,
) -> dict[str, Any]:
    if order_id:
        order = db.scalar(
            select(Order).where(Order.id == order_id, Order.user_id == user_id)
        )
    else:
        order = db.scalar(
            select(Order).where(Order.user_id == user_id).order_by(desc(Order.placed_at))
        )
    if order is None:
        raise RuleBlockedError(
            "ORDER_NOT_FOUND",
            "Order not found.",
            status_code=404,
        )
    return serialize_order(db, order)


def cancel_order_for_user(db: Session, user_id: str, order_id: str) -> dict[str, Any]:
    order = db.scalar(
        select(Order).where(Order.id == order_id, Order.user_id == user_id)
    )
    if order is None:
        raise RuleBlockedError("ORDER_NOT_FOUND", "Order not found.", status_code=404)

    sync_order_status(db, order)
    if order.status == "CANCELLED":
        return serialize_order(db, order)
    if order.status not in CANCELLABLE_STATUSES:
        raise RuleBlockedError(
            "CANCEL_NOT_ALLOWED",
            f"Order cannot be cancelled once it is {order.status}.",
            hint="Orders can only be cancelled while PLACED or ACCEPTED.",
            status_code=400,
        )

    now = datetime.now(UTC)
    order.status = "CANCELLED"
    order.cancelled_at = now
    db.add(OrderEvent(order_id=order.id, status="CANCELLED", at=now))
    db.commit()
    return serialize_order(db, order)


def get_user_usuals(db: Session, user_id: str) -> list[dict[str, Any]]:
    """Return dishes ordered at least twice by this user that still pass safety rules."""
    profile, _ = get_profile_and_point(db, user_id)
    orders = list(
        db.scalars(
            select(Order).where(Order.user_id == user_id, Order.status != "CANCELLED")
        ).all()
    )
    counts: Counter[tuple[str, str]] = Counter()
    for order in orders:
        for item in order.items_snapshot or []:
            dish_id = item.get("dish_id")
            if dish_id:
                counts[(order.restaurant_id, dish_id)] += 1

    usuals: list[dict[str, Any]] = []
    for (rest_id, dish_id), order_count in counts.most_common(10):
        if order_count < 2:
            continue
        dish = db.get(Dish, dish_id)
        rest = db.get(Restaurant, rest_id)
        if dish is None or rest is None or not dish.is_available:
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
        usuals.append(
            {
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "dish_id": dish.id,
                "dish_name": dish.name,
                "price": dish.price,
                "image_key": dish.image_key,
                "times_ordered": order_count,
            }
        )
    return usuals


def get_user_activity(db: Session, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
    capped = max(1, min(limit, 200))
    rows = list(
        db.scalars(
            select(ToolCall)
            .where(ToolCall.user_id == user_id)
            .order_by(desc(ToolCall.created_at))
            .limit(capped)
        ).all()
    )
    return [
        {
            "id": r.id,
            "source": r.source,
            "tool": r.tool,
            "input": r.input_json,
            "output": r.output_json,
            "status": r.status,
            "blocked_rule": r.blocked_rule,
            "latency_ms": r.latency_ms,
            "created_at": _ensure_utc(r.created_at).isoformat(),
        }
        for r in rows
    ]
