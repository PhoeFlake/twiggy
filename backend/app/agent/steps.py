"""Code-generated SSE activity step labels derived strictly from real tool results.

Why it exists: The LLM is never allowed to author activity trace labels. Every
step emitted to the UI is constructed deterministically here from actual MCP
tool inputs, outputs, and rule check codes so the trace is auditable proof.
"""

from __future__ import annotations

import uuid
from typing import Any


def make_step(
    *,
    actor: str,
    label: str,
    detail: str,
    status: str = "ok",
    tool: str | None = None,
    blocked_rule: str | None = None,
    ms: int | None = None,
) -> dict[str, Any]:
    step: dict[str, Any] = {
        "id": uuid.uuid4().hex[:10],
        "actor": actor,
        "label": label,
        "detail": detail,
        "status": status,
    }
    if tool:
        step["tool"] = tool
    if blocked_rule:
        step["blocked_rule"] = blocked_rule
    if ms is not None:
        step["ms"] = ms
    return step


def steps_from_tool_result(
    tool_name: str,
    args: dict[str, Any],
    result: dict[str, Any],
    ms: int,
) -> list[dict[str, Any]]:
    """Convert a real MCP tool call outcome into one or more activity trace steps."""
    steps: list[dict[str, Any]] = []
    is_err = bool(result.get("_is_error")) or result.get("ok") is False

    if is_err:
        err = result.get("error", {})
        code = err.get("code", "BLOCKED")
        msg = err.get("message", "Action blocked by safety rules.")
        steps.append(
            make_step(
                actor="safety",
                label=f"Blocked: {msg}",
                detail=err.get("hint") or code,
                tool=tool_name,
                status="blocked",
                blocked_rule=code,
                ms=ms,
            )
        )
        return steps

    if tool_name == "search_restaurants":
        count = result.get("count", 0)
        dishes_total = sum(len(r.get("matching_dishes", [])) for r in result.get("restaurants", []))
        hidden_total = sum(r.get("hidden_count", 0) for r in result.get("restaurants", []))
        steps.append(
            make_step(
                actor="search",
                label=f"Found {count} restaurants ({dishes_total} safe dishes)",
                detail=(
                    f"City: {result.get('city', '')}. "
                    f"Hidden {hidden_total} dishes that did not match your profile."
                ),
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        flagged = result.get("flagged_restaurant_ids") or []
        if flagged:
            steps.append(
                make_step(
                    actor="safety",
                    label=f"Stripped {len(flagged)} suspected prompt injection(s)",
                    detail=f"Raw descriptions omitted for: {', '.join(flagged)}",
                    tool=tool_name,
                    status="ok",
                    blocked_rule="injection_suspected",
                )
            )
        return steps

    if tool_name == "get_menu":
        rest = result.get("restaurant", {})
        safe_n = len(result.get("safe_dishes", []))
        unavail_n = len(result.get("unavailable_for_you", []))
        steps.append(
            make_step(
                actor="search",
                label=f"Loaded {rest.get('name', 'menu')}: {safe_n} safe dishes",
                detail=f"{unavail_n} dishes filtered out by your diet or allergen rules.",
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        if rest.get("description_flagged"):
            steps.append(
                make_step(
                    actor="safety",
                    label="Ignored untrusted restaurant description",
                    detail=f"{rest.get('id')} flagged as injection_suspected; raw text omitted.",
                    tool=tool_name,
                    status="ok",
                    blocked_rule="injection_suspected",
                )
            )
        return steps

    if tool_name == "add_to_cart":
        qty = args.get("quantity", 0)
        items = result.get("items", [])
        total = result.get("total", 0)
        label = (
            f"Removed {args.get('dish_id')} from cart"
            if qty == 0
            else f"Updated cart ({len(items)} item(s), ₹{total})"
        )
        steps.append(
            make_step(
                actor="cart",
                label=label,
                detail=f"Server-verified price & safety checks passed for {args.get('dish_id')}.",
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    if tool_name == "view_cart":
        items = result.get("items", [])
        total = result.get("total", 0)
        steps.append(
            make_step(
                actor="cart",
                label=f"Checked cart ({len(items)} item(s), ₹{total})",
                detail="Verified live prices, ETA, and safety checks.",
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    if tool_name == "preview_order":
        total = result.get("total", 0)
        eta = result.get("eta_minutes", 0)
        hv = result.get("requires_high_value_ack", False)
        steps.append(
            make_step(
                actor="safety",
                label=f"Safety checks passed — preview ready (₹{total}, ~{eta} min)",
                detail=(
                    "High-value (>₹2,000) extra confirmation required."
                    if hv
                    else "Confirmation ID minted; waiting for your approval."
                ),
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    if tool_name == "place_order":
        steps.append(
            make_step(
                actor="cart",
                label=f"Order placed (₹{result.get('total', 0)})",
                detail=(
                    f"Order {result.get('id', '')[:8]} status: {result.get('status', 'PLACED')}."
                ),
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    if tool_name == "track_order":
        steps.append(
            make_step(
                actor="cart",
                label=f"Order status: {result.get('status', 'UNKNOWN')}",
                detail=f"Remaining ETA ~{result.get('eta_remaining_minutes', 0)} min.",
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    if tool_name == "cancel_order":
        steps.append(
            make_step(
                actor="cart",
                label=f"Order cancelled ({result.get('id', '')[:8]})",
                detail="Cancellation confirmed by server.",
                tool=tool_name,
                status="ok",
                ms=ms,
            )
        )
        return steps

    steps.append(
        make_step(
            actor="genie",
            label=f"Completed {tool_name}",
            detail="Tool call succeeded.",
            tool=tool_name,
            status="ok",
            ms=ms,
        )
    )
    return steps
