"""Pure business rule functions for Twiggy Genie.

Why it exists: Enforces all food-safety, dietary, availability, budget,
high-value, ETA, pricing, cart-hash, and injection-detection rules in Python
code so no safety guardrail ever lives solely in an LLM prompt.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections.abc import Iterable, Sequence

from app.rules.constants import (
    ALLERGEN_SYNONYMS,
    BASE_DELIVERY_FEE_INR,
    EXTRA_FEE_PER_KM_INR,
    EXTRA_KM_THRESHOLD,
    HANDOVER_BUFFER_MINUTES,
    HIGH_VALUE_THRESHOLD_INR,
    INJECTION_MARKERS,
    MAX_DELIVERY_FEE_INR,
    MAX_ITEM_QUANTITY,
    MIN_ITEM_QUANTITY,
    TRAVEL_SPEED_KMH,
)
from app.rules.models import Check


def normalize_allergen(raw: str) -> str:
    """Normalize an allergen string to a canonical lowercase snake_case token."""
    cleaned = re.sub(r"[\s\-]+", "_", raw.strip().lower())
    return ALLERGEN_SYNONYMS.get(cleaned, cleaned)


def normalize_allergens(items: Iterable[str]) -> set[str]:
    """Normalize a collection of allergen tokens, dropping blanks."""
    return {normalize_allergen(item) for item in items if item and item.strip()}


def check_diet(diet: str, dish_veg_type: str, dish_jain_friendly: bool) -> list[Check]:
    """Validate whether a dish satisfies the user's dietary preference."""
    user_diet = diet.strip().lower()
    veg_type = dish_veg_type.strip().lower()

    if user_diet == "nonveg":
        return [
            Check(
                rule="diet",
                status="passed",
                detail="Dish matches non-veg diet.",
                code="DIET_OK",
            )
        ]

    if user_diet == "veg":
        if veg_type == "veg":
            return [
                Check(
                    rule="diet",
                    status="passed",
                    detail="Dish is vegetarian.",
                    code="DIET_OK",
                )
            ]
        return [
            Check(
                rule="diet",
                status="blocked",
                detail=f"Dish is {veg_type}, which is not allowed for a vegetarian profile.",
                code="DIET_MISMATCH",
            )
        ]

    if user_diet == "jain":
        if veg_type == "veg" and dish_jain_friendly:
            return [
                Check(
                    rule="diet",
                    status="passed",
                    detail="Dish is flagged Jain-friendly.",
                    code="DIET_OK",
                )
            ]
        return [
            Check(
                rule="diet",
                status="blocked",
                detail="Dish is not flagged Jain-friendly in the restaurant menu.",
                code="DIET_MISMATCH",
            )
        ]

    if user_diet == "eggetarian":
        if veg_type in ("veg", "egg"):
            return [
                Check(
                    rule="diet",
                    status="passed",
                    detail=f"Dish ({veg_type}) is allowed for an eggetarian profile.",
                    code="DIET_OK",
                )
            ]
        return [
            Check(
                rule="diet",
                status="blocked",
                detail=f"Dish is {veg_type}, which is not allowed for an eggetarian profile.",
                code="DIET_MISMATCH",
            )
        ]

    return [
        Check(
            rule="diet",
            status="blocked",
            detail=f"Unsupported diet setting: {diet!r}.",
            code="DIET_INVALID",
        )
    ]


def check_allergens(
    user_allergens: Sequence[str],
    dish_allergens: Sequence[str] | None,
) -> list[Check]:
    """Validate that a dish does not contain any of the user's allergens.

    If `dish_allergens` is None (missing/unlabeled) and the user has any
    allergens configured, the dish is blocked as unsafe.
    """
    user_set = normalize_allergens(user_allergens)
    if not user_set:
        return [
            Check(
                rule="allergens",
                status="passed",
                detail="No allergens configured on user profile.",
                code="ALLERGEN_OK",
            )
        ]

    if dish_allergens is None:
        return [
            Check(
                rule="allergens",
                status="blocked",
                detail="Allergen information missing for this dish; blocked for safety.",
                code="ALLERGEN_UNKNOWN",
            )
        ]

    dish_set = normalize_allergens(dish_allergens)
    matches = sorted(user_set.intersection(dish_set))
    if matches:
        return [
            Check(
                rule="allergens",
                status="blocked",
                detail=f"Dish contains allergen '{allergen}' listed on your profile.",
                code=f"ALLERGEN_{allergen.upper()}",
            )
            for allergen in matches
        ]

    return [
        Check(
            rule="allergens",
            status="passed",
            detail=f"No listed {', '.join(sorted(user_set))} allergens.",
            code="ALLERGEN_OK",
        )
    ]


def check_restaurant_open(is_open: bool, restaurant_name: str = "") -> list[Check]:
    """Ensure the restaurant is currently open and accepting orders."""
    label = restaurant_name or "This restaurant"
    if is_open:
        return [
            Check(
                rule="restaurant_open",
                status="passed",
                detail=f"{label} is open.",
                code="RESTAURANT_OPEN",
            )
        ]
    return [
        Check(
            rule="restaurant_open",
            status="blocked",
            detail=f"{label} is currently closed and cannot take orders.",
            code="RESTAURANT_CLOSED",
        )
    ]


def check_dish_availability(
    *,
    exists: bool,
    is_available: bool = True,
    matches_cart_restaurant: bool = True,
    quantity: int = 1,
) -> list[Check]:
    """Validate dish existence, availability, restaurant match, and quantity bounds."""
    checks: list[Check] = []
    if not exists:
        return [
            Check(
                rule="availability",
                status="blocked",
                detail="Dish does not exist in the catalogue.",
                code="DISH_NOT_FOUND",
            )
        ]
    if not is_available:
        checks.append(
            Check(
                rule="availability",
                status="blocked",
                detail="Dish is currently unavailable.",
                code="DISH_UNAVAILABLE",
            )
        )
    if not matches_cart_restaurant:
        checks.append(
            Check(
                rule="availability",
                status="blocked",
                detail="Cart already contains items from another restaurant.",
                code="CART_OTHER_RESTAURANT",
            )
        )
    if quantity < MIN_ITEM_QUANTITY or quantity > MAX_ITEM_QUANTITY:
        checks.append(
            Check(
                rule="quantity",
                status="blocked",
                detail=f"Quantity must be between {MIN_ITEM_QUANTITY} and {MAX_ITEM_QUANTITY}.",
                code="INVALID_QUANTITY",
            )
        )
    if not checks:
        checks.append(
            Check(
                rule="availability",
                status="passed",
                detail="Dish is available and quantity is valid.",
                code="AVAILABILITY_OK",
            )
        )
    return checks


def check_budget(
    total_inr: int,
    budget_inr: int | None,
    *,
    strict: bool = False,
) -> list[Check]:
    """Compare order total against the user's budget.

    Over-budget is a warning by default, or a block when `strict=True`.
    """
    if budget_inr is None or budget_inr <= 0:
        return [
            Check(
                rule="budget",
                status="passed",
                detail="No budget limit set.",
                code="BUDGET_UNSET",
            )
        ]
    if total_inr <= budget_inr:
        return [
            Check(
                rule="budget",
                status="passed",
                detail=f"Total ₹{total_inr} is within budget of ₹{budget_inr}.",
                code="BUDGET_OK",
            )
        ]
    return [
        Check(
            rule="budget",
            status="blocked" if strict else "warning",
            detail=f"Total ₹{total_inr} exceeds budget of ₹{budget_inr}.",
            code="OVER_BUDGET",
        )
    ]


def check_high_value(total_inr: int) -> list[Check]:
    """Flag orders above ₹2,000 as requiring explicit extra acknowledgement."""
    if total_inr > HIGH_VALUE_THRESHOLD_INR:
        return [
            Check(
                rule="high_value",
                status="warning",
                detail=(
                    f"Order total ₹{total_inr} exceeds ₹{HIGH_VALUE_THRESHOLD_INR}; "
                    "extra confirmation required."
                ),
                code="HIGH_VALUE_ACK_REQUIRED",
            )
        ]
    return [
        Check(
            rule="high_value",
            status="passed",
            detail=f"Order total ₹{total_inr} is within standard confirmation limit.",
            code="HIGH_VALUE_OK",
        )
    ]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometres between two coordinates."""
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return earth_radius_km * c


def calculate_eta_minutes(
    max_prep_minutes: int,
    rest_lat: float,
    rest_lng: float,
    addr_lat: float,
    addr_lng: float,
) -> int:
    """Compute ETA = ceil(max_prep_minutes + travel_minutes + handover_buffer)."""
    distance_km = haversine_km(rest_lat, rest_lng, addr_lat, addr_lng)
    travel_minutes = (distance_km / TRAVEL_SPEED_KMH) * 60.0
    return math.ceil(max_prep_minutes + travel_minutes + HANDOVER_BUFFER_MINUTES)


def calculate_delivery_fee(distance_km: float) -> int:
    """Compute server-side delivery fee in INR from distance."""
    if distance_km <= EXTRA_KM_THRESHOLD:
        return BASE_DELIVERY_FEE_INR
    extra_km = math.ceil(distance_km - EXTRA_KM_THRESHOLD)
    return min(MAX_DELIVERY_FEE_INR, BASE_DELIVERY_FEE_INR + extra_km * EXTRA_FEE_PER_KM_INR)


def compute_cart_hash(
    restaurant_id: str,
    items: Sequence[tuple[str, int, int]],
) -> str:
    """Compute deterministic sha256 fingerprint of a cart's contents and prices."""
    canonical_items = sorted(items, key=lambda x: x[0])
    payload = f"{restaurant_id}|" + ";".join(
        f"{dish_id}:{qty}:{price}" for dish_id, qty, price in canonical_items
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def detect_prompt_injection(text: str | None) -> bool:
    """Return True if catalog free text matches known prompt-injection markers."""
    if not text:
        return False
    lowered = text.lower()
    return any(marker in lowered for marker in INJECTION_MARKERS)


def check_dish_for_user(
    *,
    diet: str,
    user_allergens: Sequence[str],
    dish_veg_type: str,
    dish_jain_friendly: bool,
    dish_allergens: Sequence[str] | None,
    restaurant_is_open: bool | None = None,
    restaurant_name: str = "",
) -> list[Check]:
    """Run all dish-level safety checks (diet, allergens, optionally open status)."""
    checks: list[Check] = []
    checks.extend(check_diet(diet, dish_veg_type, dish_jain_friendly))
    checks.extend(check_allergens(user_allergens, dish_allergens))
    if restaurant_is_open is not None:
        checks.extend(check_restaurant_open(restaurant_is_open, restaurant_name))
    return checks


def is_blocked(checks: Sequence[Check]) -> bool:
    """Return True if any check has status == 'blocked'."""
    return any(c.status == "blocked" for c in checks)


def first_block(checks: Sequence[Check]) -> Check | None:
    """Return the first blocked check, or None if all passed/warned."""
    for c in checks:
        if c.status == "blocked":
            return c
    return None
