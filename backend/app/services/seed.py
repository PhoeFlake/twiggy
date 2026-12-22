"""Idempotent database seeder for `twiggy_genie_v1`.

Why it exists: Loads the 120 restaurants and 3,000 dishes from JSON into
Postgres/SQLite, preserves original IDs verbatim, derives `image_key` values,
and flags suspected prompt injections in `description_flagged`.
"""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Dish, Restaurant
from app.rules import detect_prompt_injection
from app.services.image_keys import derive_dish_image_key, derive_restaurant_image_key

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[3] / "data" / "twiggy_genie_v1"


def seed_database(db: Session, data_dir: Path = DEFAULT_DATA_DIR) -> tuple[int, int, int]:
    """Upsert restaurants and dishes idempotently.

    Returns (restaurants_count, dishes_count, flagged_descriptions_count).
    """
    restaurants_raw = json.loads((data_dir / "restaurants.json").read_text(encoding="utf-8"))
    dishes_raw = json.loads((data_dir / "dishes.json").read_text(encoding="utf-8"))

    cuisine_by_rest: dict[str, str] = {}
    flagged_count = 0

    for item in restaurants_raw:
        flagged = detect_prompt_injection(item.get("description"))
        if flagged:
            flagged_count += 1
        cuisine_by_rest[item["id"]] = item["cuisine"]
        rest = Restaurant(
            id=item["id"],
            name=item["name"],
            city=item["city"],
            cuisine=item["cuisine"],
            description=item["description"],
            description_flagged=flagged,
            lat=float(item["lat"]),
            lng=float(item["lng"]),
            rating=float(item["rating"]),
            open_hours=item["open_hours"],
            is_open=bool(item["is_open"]),
            price_band=int(item["price_band"]),
            image_key=derive_restaurant_image_key(item["cuisine"]),
        )
        db.merge(rest)

    db.flush()

    for item in dishes_raw:
        cuisine = cuisine_by_rest.get(item["restaurant_id"], "indian")
        dish = Dish(
            id=item["id"],
            restaurant_id=item["restaurant_id"],
            name=item["name"],
            veg_type=item["veg_type"],
            jain_friendly=bool(item["jain_friendly"]),
            spice_level=int(item["spice_level"]),
            allergens=item["allergens"],
            price=int(item["price"]),
            prep_minutes=int(item["prep_minutes"]),
            rating=float(item["rating"]),
            is_available=True,
            image_key=derive_dish_image_key(item["name"], cuisine),
        )
        db.merge(dish)

    db.commit()
    return len(restaurants_raw), len(dishes_raw), flagged_count


if __name__ == "__main__":
    with SessionLocal() as session:
        r_count, d_count, f_count = seed_database(session)
        print(
            f"Seeded {r_count} restaurants ({f_count} flagged for injection) and {d_count} dishes."
        )
