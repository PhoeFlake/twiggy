"""Twiggy Genie remote MCP server (Streamable HTTP) with 8 typed tools.

Why it exists: Exposes the exact 8 food-ordering MCP tools at `/mcp` using the
official MCP Python SDK 2.x (`MCPServer`), delegates every safety/pricing check
to `backend/app/rules/` via `commerce.py`, strips raw restaurant descriptions,
and records every invocation in `tool_calls` for the Activity trace.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from typing import Annotated, Any

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import CallToolResult, TextContent
from pydantic import Field
from sqlalchemy.orm import Session
from starlette.types import ASGIApp

from app.db import SessionLocal
from app.mcp.auth_middleware import MCPBearerAuthMiddleware, current_mcp_auth
from app.models import ToolCall
from app.services.commerce import (
    RuleBlockedError,
    cancel_order_for_user,
    create_order_preview,
    get_cart_view,
    get_order_for_user,
    get_restaurant_detail_for_user,
    place_order_from_preview,
    search_restaurants_for_user,
    update_cart_item,
)


def _ok_result(payload: dict[str, Any]) -> CallToolResult:
    body = {"ok": True, **payload}
    if "checks" not in body:
        body["checks"] = []
    return CallToolResult(
        isError=False,
        content=[TextContent(type="text", text=json.dumps(body, default=str))],
        structuredContent=body,
    )


def _err_result(code: str, message: str, hint: str = "") -> CallToolResult:
    body = {
        "ok": False,
        "error": {"code": code, "message": message, "hint": hint},
    }
    return CallToolResult(
        isError=True,
        content=[TextContent(type="text", text=json.dumps(body, default=str))],
        structuredContent=body,
    )


def _record_tool_call(
    db: Session,
    *,
    user_id: str,
    source: str,
    tool: str,
    input_json: dict[str, Any],
    output_json: dict[str, Any],
    status: str,
    blocked_rule: str | None,
    latency_ms: int,
) -> None:
    row = ToolCall(
        user_id=user_id,
        source=source,
        tool=tool,
        input_json=input_json,
        output_json=output_json,
        status=status,
        blocked_rule=blocked_rule,
        latency_ms=latency_ms,
    )
    db.add(row)
    db.commit()


def build_mcp_server(session_factory: Callable[[], Session] = SessionLocal) -> MCPServer:
    """Create the Twiggy MCPServer instance with all 8 tools registered."""
    mcp = MCPServer(
        name="twiggy-genie",
        title="Twiggy Genie Food Delivery MCP",
        instructions=(
            "Twiggy food delivery tools. All dietary, allergen, budget, and open-status "
            "rules are enforced on the server. Never place an order without calling "
            "preview_order first and obtaining the user's explicit confirmation."
        ),
        version="0.1.0",
    )

    def _run_tool(
        tool_name: str,
        input_payload: dict[str, Any],
        fn: Callable[[Session, str], dict[str, Any]],
    ) -> CallToolResult:
        auth = current_mcp_auth.get()
        if auth is None:
            return _err_result("UNAUTHORIZED", "Authentication context missing.")

        start = time.perf_counter()
        with session_factory() as db:
            try:
                result = fn(db, auth.user_id)
                latency_ms = int((time.perf_counter() - start) * 1000)

                # Flag suspected prompt injections in tool_calls audit trail
                blocked_rule: str | None = None
                for chk in result.get("checks", []):
                    if chk.get("code") == "INJECTION_SUSPECTED":
                        blocked_rule = "injection_suspected"
                        break

                _record_tool_call(
                    db,
                    user_id=auth.user_id,
                    source=auth.source,
                    tool=tool_name,
                    input_json=input_payload,
                    output_json=result,
                    status="ok",
                    blocked_rule=blocked_rule,
                    latency_ms=latency_ms,
                )
                return _ok_result(result)
            except RuleBlockedError as err:
                latency_ms = int((time.perf_counter() - start) * 1000)
                err_body = {
                    "ok": False,
                    "error": {
                        "code": err.code,
                        "message": err.message,
                        "hint": err.hint,
                    },
                }
                _record_tool_call(
                    db,
                    user_id=auth.user_id,
                    source=auth.source,
                    tool=tool_name,
                    input_json=input_payload,
                    output_json=err_body,
                    status="blocked",
                    blocked_rule=err.code,
                    latency_ms=latency_ms,
                )
                return _err_result(err.code, err.message, err.hint)
            except Exception as exc:  # pragma: no cover - defensive fallback
                latency_ms = int((time.perf_counter() - start) * 1000)
                err_body = {
                    "ok": False,
                    "error": {"code": "INTERNAL_ERROR", "message": str(exc), "hint": ""},
                }
                _record_tool_call(
                    db,
                    user_id=auth.user_id,
                    source=auth.source,
                    tool=tool_name,
                    input_json=input_payload,
                    output_json=err_body,
                    status="error",
                    blocked_rule=None,
                    latency_ms=latency_ms,
                )
                return _err_result("INTERNAL_ERROR", "Unexpected server error.")

    # 1. search_restaurants
    @mcp.tool(
        name="search_restaurants",
        description=(
            "Search restaurants in the user's city. Automatically filters out dishes that "
            "violate the user's diet or allergens and returns ETA, delivery fee, open status, "
            "up to 3 matching safe dishes per restaurant, and hidden_count."
        ),
    )
    def search_restaurants(
        query: Annotated[str | None, Field(description="Dish, cuisine, or restaurant name")] = None,
        cuisine: Annotated[
            str | None, Field(description="Cuisine filter, e.g. South Indian")
        ] = None,
        veg_only: Annotated[bool | None, Field(description="Restrict to vegetarian dishes")] = None,
        max_price: Annotated[int | None, Field(ge=1, description="Max dish price in INR")] = None,
        min_rating: Annotated[float | None, Field(ge=0.0, le=5.0)] = None,
        max_eta_minutes: Annotated[int | None, Field(ge=1, description="Max delivery ETA")] = None,
        spice_max: Annotated[int | None, Field(ge=0, le=5, description="Max spice 0-5")] = None,
        limit: Annotated[int, Field(ge=1, le=10, description="Max restaurants (<=10)")] = 10,
    ) -> CallToolResult:
        capped = max(1, min(limit, 10))
        inp = {
            "query": query,
            "cuisine": cuisine,
            "veg_only": veg_only,
            "max_price": max_price,
            "min_rating": min_rating,
            "max_eta_minutes": max_eta_minutes,
            "spice_max": spice_max,
            "limit": capped,
        }
        return _run_tool(
            "search_restaurants",
            inp,
            lambda db, uid: search_restaurants_for_user(
                db,
                uid,
                q=query,
                cuisine=cuisine,
                veg=veg_only,
                max_price=max_price,
                min_rating=min_rating,
                max_eta=max_eta_minutes,
                spice_max=spice_max,
                limit=capped,
            ),
        )

    # 2. get_menu
    @mcp.tool(
        name="get_menu",
        description=(
            "Fetch a restaurant's personalised menu split into safe_dishes and "
            "unavailable_for_you (with reason codes like ALLERGEN_PEANUT or DIET_MISMATCH)."
        ),
    )
    def get_menu(
        restaurant_id: Annotated[str, Field(description="Restaurant ID, e.g. R001")],
    ) -> CallToolResult:
        return _run_tool(
            "get_menu",
            {"restaurant_id": restaurant_id},
            lambda db, uid: get_restaurant_detail_for_user(db, uid, restaurant_id),
        )

    # 3. add_to_cart
    @mcp.tool(
        name="add_to_cart",
        description=(
            "Set the absolute quantity of a dish in the user's cart (1-10; pass 0 to remove). "
            "Blocks unsafe dishes, closed restaurants, or mixing restaurants unless "
            "clear_existing=true."
        ),
    )
    def add_to_cart(
        dish_id: Annotated[str, Field(description="Dish ID, e.g. D0001")],
        quantity: Annotated[int, Field(ge=0, le=10, description="Absolute quantity; 0 removes")],
        clear_existing: Annotated[
            bool, Field(description="Clear existing cart if switching restaurants")
        ] = False,
    ) -> CallToolResult:
        return _run_tool(
            "add_to_cart",
            {"dish_id": dish_id, "quantity": quantity, "clear_existing": clear_existing},
            lambda db, uid: update_cart_item(
                db, uid, dish_id, quantity, clear_existing=clear_existing
            ),
        )

    # 4. view_cart
    @mcp.tool(
        name="view_cart",
        description="Inspect the current cart with items, server-computed totals, ETA, and checks.",
    )
    def view_cart() -> CallToolResult:
        return _run_tool("view_cart", {}, lambda db, uid: get_cart_view(db, uid))

    # 5. preview_order
    @mcp.tool(
        name="preview_order",
        description=(
            "Revalidate the cart and generate a 5-minute single-use confirmation_id required "
            "by place_order. For totals above ₹2,000 also returns requires_high_value_ack=true "
            "and an ack_code."
        ),
    )
    def preview_order(
        address_id: Annotated[str | None, Field(description="Optional delivery address ID")] = None,
    ) -> CallToolResult:
        return _run_tool(
            "preview_order",
            {"address_id": address_id},
            lambda db, uid: create_order_preview(db, uid, address_id=address_id),
        )

    # 6. place_order
    @mcp.tool(
        name="place_order",
        description=(
            "Place an order strictly using a valid, unexpired, single-use confirmation_id from "
            "preview_order. Orders above ₹2,000 also require the matching high_value_ack_code."
        ),
    )
    def place_order(
        confirmation_id: Annotated[str, Field(description="Confirmation ID from preview_order")],
        high_value_ack_code: Annotated[
            str | None, Field(description="Required ack_code when total > ₹2,000")
        ] = None,
        payment_mode: Annotated[
            str, Field(description="Payment mode: pay_now or pay_on_delivery")
        ] = "pay_on_delivery",
        payment_method: Annotated[
            str | None, Field(description="Optional payment method such as UPI or Card")
        ] = None,
    ) -> CallToolResult:
        return _run_tool(
            "place_order",
            {
                "confirmation_id": confirmation_id,
                "high_value_ack_code": high_value_ack_code,
                "payment_mode": payment_mode,
                "payment_method": payment_method,
            },
            lambda db, uid: place_order_from_preview(
                db,
                uid,
                confirmation_id,
                high_value_ack_code=high_value_ack_code,
                payment_mode=payment_mode,
                payment_method=payment_method,
            ),
        )

    # 7. track_order
    @mcp.tool(
        name="track_order",
        description=(
            "Track an order's live simulated status, remaining ETA, and event timeline. "
            "Defaults to the user's most recent order when order_id is omitted."
        ),
    )
    def track_order(
        order_id: Annotated[str | None, Field(description="Optional order ID")] = None,
    ) -> CallToolResult:
        return _run_tool(
            "track_order",
            {"order_id": order_id},
            lambda db, uid: get_order_for_user(db, uid, order_id),
        )

    # 8. cancel_order
    @mcp.tool(
        name="cancel_order",
        description="Cancel an order. Allowed only while status is PLACED or ACCEPTED.",
    )
    def cancel_order(
        order_id: Annotated[str, Field(description="Order ID to cancel")],
    ) -> CallToolResult:
        return _run_tool(
            "cancel_order",
            {"order_id": order_id},
            lambda db, uid: cancel_order_for_user(db, uid, order_id),
        )

    return mcp


def create_mcp_asgi_app(
    session_factory: Callable[[], Session] = SessionLocal,
) -> tuple[MCPServer, ASGIApp]:
    """Build the MCPServer and its bearer-authenticated Streamable HTTP ASGI app."""
    mcp = build_mcp_server(session_factory=session_factory)
    # Mounted at `/mcp` inside FastAPI, so internal path is `/`.
    # stateless_http=True ensures clean operation across serverless/free-tier restarts.
    starlette_app = mcp.streamable_http_app(
        streamable_http_path="/",
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )
    wrapped: ASGIApp = MCPBearerAuthMiddleware(starlette_app, session_factory=session_factory)
    return mcp, wrapped
