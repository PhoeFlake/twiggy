"""Idempotent database seeder for `twiggy_genie_v1`.

Why it exists: Loads the 120 restaurants and 3,000 dishes from JSON into
Postgres/SQLite, preserves original IDs verbatim, derives `image_key` values,
and flags suspected prompt injections in `description_flagged`. Uses bulk
`ON CONFLICT DO UPDATE` on Postgres so container startup completes in <1s.
"""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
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
    rest_rows: list[dict] = []

    for item in restaurants_raw:
        flagged = detect_prompt_injection(item.get("description"))
        if flagged:
            flagged_count += 1
        cuisine_by_rest[item["id"]] = item["cuisine"]
        rest_rows.append(
            {
                "id": item["id"],
                "name": item["name"],
                "city": item["city"],
                "cuisine": item["cuisine"],
                "description": item["description"],
                "description_flagged": flagged,
                "lat": float(item["lat"]),
                "lng": float(item["lng"]),
                "rating": float(item["rating"]),
                "open_hours": item["open_hours"],
                "is_open": bool(item["is_open"]),
                "price_band": int(item["price_band"]),
                "image_key": derive_restaurant_image_key(item["cuisine"]),
            }
        )

    dish_rows: list[dict] = []
    for item in dishes_raw:
        cuisine = cuisine_by_rest.get(item["restaurant_id"], "indian")
        dish_rows.append(
            {
                "id": item["id"],
                "restaurant_id": item["restaurant_id"],
                "name": item["name"],
                "veg_type": item["veg_type"],
                "jain_friendly": bool(item["jain_friendly"]),
                "spice_level": int(item["spice_level"]),
                "allergens": item["allergens"],
                "price": int(item["price"]),
                "prep_minutes": int(item["prep_minutes"]),
                "rating": float(item["rating"]),
                "is_available": True,
                "image_key": derive_dish_image_key(item["name"], cuisine),
            }
        )

    dialect = db.bind.dialect.name if db.bind is not None else ""
    if dialect == "postgresql":
        r_stmt = pg_insert(Restaurant).values(rest_rows)
        r_stmt = r_stmt.on_conflict_do_update(
            index_elements=[Restaurant.id],
            set_={
                col: getattr(r_stmt.excluded, col)
                for col in rest_rows[0]
                if col != "id"
            },
        )
        db.execute(r_stmt)

        for i in range(0, len(dish_rows), 500):
            chunk = dish_rows[i : i + 500]
            d_stmt = pg_insert(Dish).values(chunk)
            d_stmt = d_stmt.on_conflict_do_update(
                index_elements=[Dish.id],
                set_={
                    col: getattr(d_stmt.excluded, col)
                    for col in chunk[0]
                    if col != "id"
                },
            )
            db.execute(d_stmt)
    else:
        for row in rest_rows:
            db.merge(Restaurant(**row))
        db.flush()
        for row in dish_rows:
            db.merge(Dish(**row))

    db.commit()
    return len(rest_rows), len(dish_rows), flagged_count


if __name__ == "__main__":
    with SessionLocal() as session:
        existing_r = session.scalar(select(func.count(Restaurant.id))) or 0
        existing_d = session.scalar(select(func.count(Dish.id))) or 0
        if existing_r >= 120 and existing_d >= 3000:
            print(f"Database already seeded ({existing_r} restaurants, {existing_d} dishes).")
        else:
            r_count, d_count, f_count = seed_database(session)
            print(
                f"Seeded {r_count} restaurants ({f_count} flagged for injection) "
                f"and {d_count} dishes."
            )
