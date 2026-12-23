"""Stateless order status simulator driven by elapsed wall-clock time.

Why it exists: Advances orders through PLACED -> ACCEPTED -> PREPARING ->
OUT_FOR_DELIVERY -> DELIVERED without background workers or cron jobs, scaled
by `SIM_SPEED` (realistic for demos, fast for evals) and persisted lazily to
`order_events` the first time each stage is observed.
"""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Order, OrderEvent

ORDER_STAGES: tuple[str, ...] = (
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
)

# Cumulative seconds after `placed_at` at SIM_SPEED=1.0 (demo-friendly ~3 min lifecycle)
STAGE_OFFSETS_SECONDS: dict[str, int] = {
    "PLACED": 0,
    "ACCEPTED": 20,
    "PREPARING": 50,
    "OUT_FOR_DELIVERY": 110,
    "DELIVERED": 180,
}

CANCELLABLE_STATUSES: frozenset[str] = frozenset({"PLACED", "ACCEPTED"})


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def compute_simulated_status(
    placed_at: datetime,
    now: datetime | None = None,
    sim_speed: float | None = None,
) -> tuple[str, list[tuple[str, datetime]]]:
    """Return (current_status, list of (stage, reached_at)) for an uncancelled order."""
    speed = sim_speed if sim_speed is not None else max(get_settings().sim_speed, 0.01)
    start = _ensure_utc(placed_at)
    current_time = _ensure_utc(now or datetime.now(UTC))
    elapsed = max(0.0, (current_time - start).total_seconds())

    reached: list[tuple[str, datetime]] = []
    latest_status = "PLACED"
    for stage in ORDER_STAGES:
        scaled_offset = STAGE_OFFSETS_SECONDS[stage] / speed
        if elapsed >= scaled_offset:
            reached.append((stage, start + timedelta(seconds=scaled_offset)))
            latest_status = stage
    return latest_status, reached


def sync_order_status(
    db: Session,
    order: Order,
    now: datetime | None = None,
    sim_speed: float | None = None,
) -> list[OrderEvent]:
    """Advance `order.status` from elapsed time and insert any newly observed `order_events`."""
    existing_events = list(
        db.scalars(
            select(OrderEvent).where(OrderEvent.order_id == order.id).order_by(OrderEvent.at)
        ).all()
    )
    if order.status == "CANCELLED":
        return existing_events

    latest_status, reached = compute_simulated_status(
        order.placed_at, now=now, sim_speed=sim_speed
    )
    seen = {e.status for e in existing_events}
    changed = False
    for stage, stage_at in reached:
        if stage not in seen:
            ev = OrderEvent(order_id=order.id, status=stage, at=stage_at)
            db.add(ev)
            existing_events.append(ev)
            seen.add(stage)
            changed = True

    if order.status != latest_status:
        order.status = latest_status
        changed = True

    if changed:
        db.commit()
        existing_events.sort(key=lambda e: _ensure_utc(e.at))

    return existing_events


def remaining_eta_minutes(
    order: Order,
    now: datetime | None = None,
    sim_speed: float | None = None,
) -> int:
    """Estimate remaining ETA minutes based on progress toward DELIVERED."""
    if order.status in ("DELIVERED", "CANCELLED"):
        return 0
    speed = sim_speed if sim_speed is not None else max(get_settings().sim_speed, 0.01)
    start = _ensure_utc(order.placed_at)
    current_time = _ensure_utc(now or datetime.now(UTC))
    elapsed = max(0.0, (current_time - start).total_seconds())
    total_sim_seconds = STAGE_OFFSETS_SECONDS["DELIVERED"] / speed
    if total_sim_seconds <= 0:
        return 0
    fraction_left = max(0.0, 1.0 - (elapsed / total_sim_seconds))
    return max(1, math.ceil(order.eta_minutes_at_placement * fraction_left))
