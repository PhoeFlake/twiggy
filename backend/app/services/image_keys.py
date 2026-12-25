"""Deterministic image_key derivation for restaurants and dishes.

Why it exists: Maps all 120 restaurants and 3,000 dishes to a compact, reusable
set of real food photo keys (`web/public/images/food/<image_key>.webp`) with no
SVG or emoji food art.
"""

from __future__ import annotations

import re

DISH_KEYWORD_MAP: tuple[tuple[tuple[str, ...], str], ...] = (
    # Specific dish photos (checked before broader cuisine/ingredient keywords)
    (("vada pav",), "dish-vada-pav"),
    (("lemon rice",), "dish-lemon-rice"),
    (("jeera rice",), "dish-jeera-rice"),
    (("paneer tikka salad",), "dish-paneer-tikka-salad"),
    (("chilli paneer",), "dish-chilli-paneer"),
    (("chettinad chicken",), "dish-chettinad-chicken"),
    (("rogan josh",), "dish-rogan-josh"),
    (("kathi roll",), "dish-chicken-kathi-roll"),
    (("chole bhature",), "dish-chole-bhature"),
    # General dish category photos
    (("biryani", "pulao"), "dish-biryani"),
    (("dosa", "uttapam"), "dish-masala-dosa"),
    (("idli", "vada", "pongal", "upma"), "dish-idli-vada"),
    (("salad", "quinoa", "sprout"), "dish-salad-bowl"),
    (("paneer",), "dish-paneer-curry"),
    (
        ("butter chicken", "chicken tikka masala", "chicken curry", "kadai chicken"),
        "dish-chicken-curry",
    ),
    (("tandoori", "tikka", "kebab", "seekh"), "dish-tandoori-tikka"),
    (("dal", "rajma", "chole", "sambar", "rasam"), "dish-dal-curry"),
    (("naan", "roti", "paratha", "kulcha", "bhature"), "dish-roti-naan"),
    (("fried rice", "schezwan rice"), "dish-fried-rice"),
    (("noodle", "chowmein", "hakka", "ramen"), "dish-noodles"),
    (("manchurian", "chilli", "kung pao", "gobi"), "dish-manchurian"),
    (("momo", "dimsum", "dumpling", "spring roll"), "dish-momos"),
    (("chaat", "bhel", "sev puri", "pani puri", "dahi puri", "papdi"), "dish-chaat"),
    (("samosa", "pakora", "kachori", "tikki"), "dish-samosa-snack"),
    (("pav bhaji", "misal"), "dish-pav-bhaji"),
    (("prawn", "shrimp", "crab", "lobster", "calamari", "squid"), "dish-prawn-seafood"),
    (("fish", "pomfret", "surmai", "salmon"), "dish-fish-curry"),
    (("egg", "omelette", "bhurji", "shakshuka"), "dish-egg-curry"),
    (("bowl", "wrap", "grilled", "poke", "smoothie"), "dish-healthy-bowl"),
    (("gulab jamun", "rasgulla", "rasmalai", "jalebi"), "dish-gulab-jamun"),
    (("ice cream", "kulfi", "sundae", "gelato", "falooda"), "dish-ice-cream"),
    (("cake", "brownie", "pastry", "tiramisu", "mousse", "cheesecake"), "dish-cake-brownie"),
    (("halwa", "kheer", "payasam", "barfi", "ladoo", "mysore pak"), "dish-halwa-kheer"),
    (("thali", "meal"), "dish-thali"),
    (("soup", "manchow"), "dish-soup"),
    (("lassi", "chai", "coffee", "juice", "shake", "cooler", "soda"), "dish-beverage"),
)


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")


def derive_restaurant_image_key(cuisine: str) -> str:
    """Return a cover image key based on the restaurant's primary cuisine."""
    return f"cover-{_slug(cuisine)}"


def derive_dish_image_key(name: str, cuisine: str) -> str:
    """Return a dish image key from dish name keywords, falling back to cuisine."""
    lowered = name.lower()
    for keywords, key in DISH_KEYWORD_MAP:
        if any(kw in lowered for kw in keywords):
            return key
    return f"dish-{_slug(cuisine)}"
