"""Generate `docs/IMAGES_NEEDED.md` by scanning all restaurants and dishes.

Why it exists: Calculates exact image coverage across the 120 restaurants and
3,000 dishes so a compact set of real `.webp` food photos covers the entire app,
sorted by coverage and grouped into the 5 user supply batches.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.image_keys import (  # noqa: E402
    derive_dish_image_key,
    derive_restaurant_image_key,
)

DATA_DIR = REPO_ROOT / "data" / "twiggy_genie_v1"
OUT_PATH = REPO_ROOT / "docs" / "IMAGES_NEEDED.md"

DESCRIPTIONS: dict[str, str] = {
    "cat-biryani": "Top-down bowl of fragrant Indian biryani with saffron rice and raita",
    "cat-south-indian": "Crisp golden masala dosa with coconut chutney and sambar",
    "cat-north-indian": "Rich paneer curry with garlic naan in a copper bowl",
    "cat-chinese": "Wok-tossed Indo-Chinese noodles and chilli paneer",
    "cat-street-food": "Colourful Indian chaat plate with sev, chutneys, and pomegranate",
    "cat-healthy": "Fresh colourful grain and grilled protein salad bowl",
    "cat-seafood": "Coastal spiced fish or prawn curry with steamed rice",
    "cat-desserts": "Warm Indian gulab jamun garnished with pistachios",
    "hero-banner": "Overhead spread of spicy Indian dishes in warm lighting",
    "hero-login": "Editorial vertical shot of signature biryani and curry spread",
    "empty-cart": "Warm minimalist ceramic plate on cream table",
    "empty-orders": "Cozy food delivery bag on warm wooden counter",
    "cover-south-indian": "South Indian restaurant spread: dosa, idli, filter coffee",
    "cover-north-indian": "North Indian thali with curries, naan, and dal makhani",
    "cover-chinese": "Indo-Chinese spread: hakka noodles, fried rice, manchurian",
    "cover-biryani": "Steaming handi biryani served with mirchi ka salan and raita",
    "cover-desserts": "Assorted Indian sweets and desserts platter",
    "cover-healthy": "Vibrant healthy bowls, wraps, and fresh juices",
    "cover-seafood": "Coastal seafood thali with grilled fish and prawn curry",
    "cover-street-food": "Vibrant Indian street food platter: pani puri, samosa, pav bhaji",
}


def _dish_desc(key: str) -> str:
    nice = key.replace("dish-", "").replace("-", " ").title()
    return f"Appetising close-up photo of {nice} served fresh in a bowl or plate"


def _row(fname: str, desc: str, ratio: str, size: str, screens: str, cov: str) -> str:
    return f"| `{fname}` | {desc} | {ratio} | {size} | {screens} | {cov} |"


def main() -> None:
    restaurants = json.loads((DATA_DIR / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((DATA_DIR / "dishes.json").read_text(encoding="utf-8"))

    cuisine_by_rest = {r["id"]: r["cuisine"] for r in restaurants}
    cover_counts = Counter(derive_restaurant_image_key(r["cuisine"]) for r in restaurants)
    dish_counts = Counter(
        derive_dish_image_key(d["name"], cuisine_by_rest.get(d["restaurant_id"], "indian"))
        for d in dishes
    )

    hdr = (
        "| File name | What it should show | Aspect ratio | Size "
        "| Used on screens | Coverage |"
    )
    sep = "| --- | --- | --- | --- | --- | --- |"

    lines: list[str] = [
        "<!--",
        "Purpose: Inventory of real food photography files (`web/public/images/food/<file>.webp`)",
        "required to replace text placeholders across all 120 restaurants and 3,000 dishes.",
        "-->",
        "",
        "# Images Needed (`web/public/images/food/`)",
        "",
        "Drop images you have the rights to use (JPG/PNG/WebP) into `web/public/images/food/`.",
        "Every file below maps directly to an `image_key` rendered by `ImageSlot`.",
        "",
        "## Batch 1 — Category Tiles (8 images)",
        "",
        hdr,
        sep,
    ]

    for key in [
        "cat-biryani",
        "cat-south-indian",
        "cat-north-indian",
        "cat-chinese",
        "cat-street-food",
        "cat-healthy",
        "cat-seafood",
        "cat-desserts",
    ]:
        lines.append(_row(f"{key}.webp", DESCRIPTIONS[key], "1:1", "600×600", "Home", "Category"))

    lines.extend(
        [
            "",
            "## Batch 2 — Hero, Banner & Login Images (2 images)",
            "",
            hdr,
            sep,
            _row(
                "hero-banner.webp",
                DESCRIPTIONS["hero-banner"],
                "16:9",
                "1600×900",
                "Home",
                "Ask Genie hero",
            ),
            _row(
                "hero-login.webp",
                DESCRIPTIONS["hero-login"],
                "3:4",
                "1200×1600",
                "Login & Signup",
                "Auth header",
            ),
            "",
            "## Batch 3 — Restaurant Cover Images by Cuisine (8 images)",
            "",
            hdr,
            sep,
        ]
    )

    for key, count in cover_counts.most_common():
        desc = DESCRIPTIONS.get(key, f"Restaurant spread for {key.replace('cover-', '')}")
        lines.append(
            _row(
                f"{key}.webp",
                desc,
                "4:3",
                "1000×750",
                "Home, Filters, Menu",
                f"{count} restaurants",
            )
        )

    lines.extend(
        [
            "",
            f"## Batch 4 — Dish Images ({len(dish_counts)} types covering all 3,000 dishes)",
            "",
            hdr,
            sep,
        ]
    )

    for key, count in dish_counts.most_common():
        lines.append(
            _row(
                f"{key}.webp",
                _dish_desc(key),
                "1:1",
                "600×600",
                "Menu, Cart, Orders",
                f"{count} dishes",
            )
        )

    lines.extend(
        [
            "",
            "## Batch 5 — Empty & Onboarding States (2 images)",
            "",
            hdr,
            sep,
            _row(
                "empty-cart.webp",
                DESCRIPTIONS["empty-cart"],
                "1:1",
                "600×600",
                "Cart",
                "Empty cart state",
            ),
            _row(
                "empty-orders.webp",
                DESCRIPTIONS["empty-orders"],
                "1:1",
                "600×600",
                "Orders",
                "Empty orders state",
            ),
            "",
        ]
    )

    OUT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(
        f"Wrote {OUT_PATH} ({len(cover_counts)} covers, {len(dish_counts)} dish types, "
        f"covering {sum(dish_counts.values())} dishes)."
    )


if __name__ == "__main__":
    main()
