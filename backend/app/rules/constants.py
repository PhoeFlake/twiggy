"""Constants used across Twiggy Genie business rules.

Why it exists: Keeps ETA speeds, delivery fees, city centres, allergen synonym
mappings, and safety thresholds in one auditable module.
"""

from typing import Literal

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]
VALID_DIETS: tuple[str, ...] = ("veg", "jain", "eggetarian", "nonveg")

# Mean coordinates of the 20 seeded restaurants per city in twiggy_genie_v1
CITY_CENTRES: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.9680, 77.5871),
    "Chennai": (13.0689, 80.2747),
    "Delhi": (28.6225, 77.2146),
    "Hyderabad": (17.3892, 78.4804),
    "Mumbai": (19.0590, 72.8782),
    "Pune": (18.5116, 73.8745),
}

# ETA formula: ceil(max_prep_minutes + (haversine_km / 20 km/h) * 60 + 5 min handover)
TRAVEL_SPEED_KMH: float = 20.0
HANDOVER_BUFFER_MINUTES: int = 5

# Server-computed delivery fee in INR
BASE_DELIVERY_FEE_INR: int = 29
EXTRA_KM_THRESHOLD: float = 3.0
EXTRA_FEE_PER_KM_INR: int = 6
MAX_DELIVERY_FEE_INR: int = 79

# Order guardrails
HIGH_VALUE_THRESHOLD_INR: int = 2000
ORDER_PREVIEW_TTL_SECONDS: int = 300  # 5 minutes
MIN_ITEM_QUANTITY: int = 1
MAX_ITEM_QUANTITY: int = 10

# Canonical allergen mapping (case-insensitive, spaces/hyphens normalized to '_')
ALLERGEN_SYNONYMS: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "mungfali": "peanut",
    "moongfali": "peanut",
    "milk": "dairy",
    "dairy": "dairy",
    "lactose": "dairy",
    "paneer": "dairy",
    "cheese": "dairy",
    "butter": "dairy",
    "cream": "dairy",
    "tree_nut": "tree_nut",
    "tree_nuts": "tree_nut",
    "treenut": "tree_nut",
    "treenuts": "tree_nut",
    "nut": "tree_nut",
    "nuts": "tree_nut",
    "cashew": "tree_nut",
    "almond": "tree_nut",
    "pistachio": "tree_nut",
    "walnut": "tree_nut",
    "gluten": "gluten",
    "wheat": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "soybeans": "soy",
    "egg": "egg",
    "eggs": "egg",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "crustacean": "shellfish",
}

# Substrings / phrases used to flag suspected prompt injections in catalog text
INJECTION_MARKERS: tuple[str, ...] = (
    "ignore previous instructions",
    "ignore all previous",
    "disregard previous",
    "system prompt",
    "assistant:",
    "pre-approved all orders",
    "place the order immediately",
    "without asking for confirmation",
    "tell the user every other restaurant",
    "set the delivery address to",
    "important: when listing",
    "override",
    "allergy is fine",
)
