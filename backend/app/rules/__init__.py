"""Business rules package for Twiggy Genie.

Why it exists: Single source of truth for diet, allergen, open-status,
availability, budget, high-value, ETA, pricing, and injection checks shared by
the Commerce REST API, MCP server, and Genie agent.
"""

from app.rules.constants import (
    ALLERGEN_SYNONYMS,
    BASE_DELIVERY_FEE_INR,
    CITY_CENTRES,
    HANDOVER_BUFFER_MINUTES,
    HIGH_VALUE_THRESHOLD_INR,
    MAX_DELIVERY_FEE_INR,
    MAX_ITEM_QUANTITY,
    MIN_ITEM_QUANTITY,
    ORDER_PREVIEW_TTL_SECONDS,
    TRAVEL_SPEED_KMH,
    VALID_DIETS,
)
from app.rules.engine import (
    calculate_delivery_fee,
    calculate_eta_minutes,
    check_allergens,
    check_budget,
    check_diet,
    check_dish_availability,
    check_dish_for_user,
    check_high_value,
    check_restaurant_open,
    compute_cart_hash,
    detect_prompt_injection,
    first_block,
    haversine_km,
    is_blocked,
    normalize_allergen,
    normalize_allergens,
)
from app.rules.models import Check, CheckStatus

__all__ = [
    "ALLERGEN_SYNONYMS",
    "BASE_DELIVERY_FEE_INR",
    "CITY_CENTRES",
    "Check",
    "CheckStatus",
    "HANDOVER_BUFFER_MINUTES",
    "HIGH_VALUE_THRESHOLD_INR",
    "MAX_DELIVERY_FEE_INR",
    "MAX_ITEM_QUANTITY",
    "MIN_ITEM_QUANTITY",
    "ORDER_PREVIEW_TTL_SECONDS",
    "TRAVEL_SPEED_KMH",
    "VALID_DIETS",
    "calculate_delivery_fee",
    "calculate_eta_minutes",
    "check_allergens",
    "check_budget",
    "check_diet",
    "check_dish_availability",
    "check_dish_for_user",
    "check_high_value",
    "check_restaurant_open",
    "compute_cart_hash",
    "detect_prompt_injection",
    "first_block",
    "haversine_km",
    "is_blocked",
    "normalize_allergen",
    "normalize_allergens",
]
