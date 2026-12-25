"""Commerce REST endpoints: restaurants, menus, cart, orders, SSE stream, usuals, activity.

Why it exists: Exposes the Twiggy food delivery catalog, cart, order lifecycle,
and activity history under `/api`, translating `RuleBlockedError` into structured
JSON error payloads with rule codes and hints.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import Order, User
from app.services.auth import get_current_user
from app.services.commerce import (
    RuleBlockedError,
    cancel_order_for_user,
    clear_cart,
    create_order_preview,
    get_cart_view,
    get_order_for_user,
    get_restaurant_detail_for_user,
    get_user_activity,
    get_user_usuals,
    list_orders_for_user,
    place_order_from_preview,
    search_restaurants_for_user,
    serialize_order,
    update_cart_item,
)

router = APIRouter(tags=["commerce"])


def _raise_http(err: RuleBlockedError) -> None:
    raise HTTPException(
        status_code=err.status_code,
        detail={
            "ok": False,
            "error": {
                "code": err.code,
                "message": err.message,
                "hint": err.hint,
            },
            "checks": [c.model_dump() for c in err.checks],
        },
    )


# --- Request Schemas ---


class CartItemUpdateRequest(BaseModel):
    dish_id: str = Field(min_length=1, max_length=32)
    quantity: int = Field(ge=0, le=100)
    clear_existing: bool = False


class OrderPreviewRequest(BaseModel):
    address_id: str | None = None
    strict_budget: bool = False


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    high_value_ack_code: str | None = None
    payment_mode: str = "pay_on_delivery"
    payment_method: str | None = None


# --- Catalog ---


@router.get("/restaurants")
def list_restaurants(
    q: str | None = None,
    cuisine: str | None = None,
    veg: bool | None = None,
    max_price: int | None = Query(default=None, ge=1),
    min_rating: float | None = Query(default=None, ge=0.0, le=5.0),
    max_eta: int | None = Query(default=None, ge=1),
    spice_max: int | None = Query(default=None, ge=0, le=5),
    open_now: bool = False,
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return search_restaurants_for_user(
            db,
            user.id,
            q=q,
            cuisine=cuisine,
            veg=veg,
            max_price=max_price,
            min_rating=min_rating,
            max_eta=max_eta,
            spice_max=spice_max,
            open_now=open_now,
            limit=limit,
        )
    except RuleBlockedError as err:
        _raise_http(err)


@router.get("/restaurants/{restaurant_id}")
def get_restaurant(
    restaurant_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        detail = get_restaurant_detail_for_user(db, user.id, restaurant_id)
        return {
            "restaurant": detail["restaurant"],
            "safe_dish_count": len(detail["safe_dishes"]),
            "unavailable_count": len(detail["unavailable_for_you"]),
            "checks": detail["checks"],
        }
    except RuleBlockedError as err:
        _raise_http(err)


@router.get("/restaurants/{restaurant_id}/menu")
def get_restaurant_menu(
    restaurant_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return get_restaurant_detail_for_user(db, user.id, restaurant_id)
    except RuleBlockedError as err:
        _raise_http(err)


# --- Cart ---


@router.get("/cart")
def get_cart(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return get_cart_view(db, user.id)
    except RuleBlockedError as err:
        _raise_http(err)


@router.put("/cart/items")
def put_cart_item(
    payload: CartItemUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return update_cart_item(
            db,
            user.id,
            payload.dish_id,
            payload.quantity,
            clear_existing=payload.clear_existing,
        )
    except RuleBlockedError as err:
        _raise_http(err)


@router.delete("/cart")
def delete_cart(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return clear_cart(db, user.id)
    except RuleBlockedError as err:
        _raise_http(err)


# --- Orders ---


@router.post("/orders/preview")
def preview_order(
    payload: OrderPreviewRequest | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    req = payload or OrderPreviewRequest()
    try:
        return create_order_preview(
            db,
            user.id,
            address_id=req.address_id,
            strict_budget=req.strict_budget,
        )
    except RuleBlockedError as err:
        _raise_http(err)


@router.post("/orders", status_code=201)
def place_order(
    payload: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return place_order_from_preview(
            db,
            user.id,
            payload.confirmation_id,
            high_value_ack_code=payload.high_value_ack_code,
            payment_mode=payload.payment_mode,
            payment_method=payload.payment_method,
        )
    except RuleBlockedError as err:
        _raise_http(err)


@router.get("/orders")
def list_orders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return list_orders_for_user(db, user.id)


@router.get("/orders/{order_id}")
def get_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return get_order_for_user(db, user.id, order_id)
    except RuleBlockedError as err:
        _raise_http(err)


@router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return cancel_order_for_user(db, user.id, order_id)
    except RuleBlockedError as err:
        _raise_http(err)


@router.get("/orders/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    once: bool = Query(default=False, description="Emit current snapshot and close (for tests)"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Server-Sent Events stream of live order status updates."""
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")

    initial_payload = serialize_order(db, order)

    async def event_generator() -> AsyncGenerator[str, None]:
        last_status = initial_payload["status"]
        yield f"event: order\ndata: {json.dumps(initial_payload)}\n\n"
        if once or last_status in ("DELIVERED", "CANCELLED"):
            yield "event: done\ndata: {}\n\n"
            return

        # Poll stateless simulator periodically until terminal state (max 5 minutes)
        for _ in range(150):
            await asyncio.sleep(2.0)
            with SessionLocal() as poll_db:
                current = poll_db.scalar(
                    select(Order).where(Order.id == order_id, Order.user_id == user.id)
                )
                if current is None:
                    break
                snapshot = serialize_order(poll_db, current)
                if snapshot["status"] != last_status:
                    last_status = snapshot["status"]
                    yield f"event: order\ndata: {json.dumps(snapshot)}\n\n"
                if last_status in ("DELIVERED", "CANCELLED"):
                    yield "event: done\ndata: {}\n\n"
                    return

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


# --- User Usuals & Activity ---


@router.get("/me/usuals")
def get_usuals(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    try:
        return get_user_usuals(db, user.id)
    except RuleBlockedError as err:
        _raise_http(err)


@router.get("/me/activity")
def get_activity(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return get_user_activity(db, user.id, limit=limit)
