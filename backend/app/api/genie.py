"""Streaming SSE endpoint `POST /api/genie/chat` for the Genie agent.

Why it exists: Persists multi-turn conversation state in Postgres, connects
Genie to `/mcp` with the user's bearer token, and streams structured SSE events
(`step`, `delta`, `cart`, `approval_required`, `order`, `done`) to the web UI
and headless eval harness.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncGenerator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agent.graph import run_genie_turn
from app.agent.mcp_client import open_genie_mcp_client
from app.db import get_db
from app.models import Conversation, Profile, User
from app.services.auth import get_current_user
from app.services.commerce import get_user_usuals

router = APIRouter(tags=["genie"])
_bearer = HTTPBearer(auto_error=False)


class GenieChatRequest(BaseModel):
    message: str = Field(default="", max_length=2000)
    conversation_id: str | None = None
    approve: bool = False
    confirmation_id: str | None = None
    high_value_ack_code: str | None = None


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.post("/genie/chat")
async def genie_chat(
    payload: GenieChatRequest,
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    if not payload.message.strip() and not payload.approve:
        raise HTTPException(status_code=422, detail="Either message or approve=true is required.")

    raw_token = credentials.credentials if credentials else ""
    profile_row = db.get(Profile, user.id)
    if profile_row is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    profile_dict = {
        "diet": profile_row.diet,
        "allergens": list(profile_row.allergens or []),
        "city": profile_row.city,
        "default_budget": profile_row.default_budget,
        "default_address_id": profile_row.default_address_id,
    }
    usuals = get_user_usuals(db, user.id)

    conv: Conversation | None = None
    if payload.conversation_id:
        conv = db.scalar(
            select(Conversation).where(
                Conversation.id == payload.conversation_id,
                Conversation.user_id == user.id,
            )
        )
    if conv is None:
        conv = Conversation(
            id=payload.conversation_id or str(uuid.uuid4()),
            user_id=user.id,
            messages=[],
            pending_preview=None,
            high_value_prompted=False,
        )
        db.add(conv)
        db.commit()

    conv_id = conv.id
    history = list(conv.messages or [])
    pending_preview = conv.pending_preview
    hv_prompted = bool(conv.high_value_prompted)

    # Optional test override via app.state.genie_llm
    override_llm = getattr(request.app.state, "genie_llm", None)

    async def stream() -> AsyncGenerator[str, None]:
        async with open_genie_mcp_client(request.app, raw_token) as mcp:
            outcome = await run_genie_turn(
                mcp=mcp,
                user_message=payload.message or "yes",
                profile=profile_dict,
                usuals=usuals,
                history=history,
                pending_preview=pending_preview,
                high_value_prompted=hv_prompted,
                approve=payload.approve,
                confirmation_id=payload.confirmation_id,
                high_value_ack_code=payload.high_value_ack_code,
                llm=override_llm,
            )

        # Persist updated conversation state
        new_history = history + [
            {"role": "user", "content": payload.message or "yes"},
            {"role": "assistant", "content": outcome["reply_text"]},
        ]
        conv.messages = new_history[-20:]
        conv.pending_preview = outcome["pending_preview"]
        conv.high_value_prompted = outcome["high_value_prompted"]
        db.commit()

        for step in outcome["steps"]:
            yield _sse("step", step)

        # Stream reply text in readable chunks
        reply = outcome["reply_text"]
        words = reply.split(" ")
        for i in range(0, len(words), 6):
            chunk = " ".join(words[i : i + 6])
            if i + 6 < len(words):
                chunk += " "
            yield _sse("delta", {"text": chunk})

        if outcome["cart"] is not None:
            cart_clean = {k: v for k, v in outcome["cart"].items() if k != "_is_error"}
            yield _sse("cart", cart_clean)

        prev = outcome["pending_preview"]
        if prev is not None:
            yield _sse(
                "approval_required",
                {
                    "confirmation_id": prev.get("confirmation_id"),
                    "summary": prev.get("summary"),
                    "total": prev.get("total"),
                    "eta": prev.get("eta_minutes"),
                    "expires_at": prev.get("expires_at"),
                    "high_value": bool(prev.get("requires_high_value_ack")),
                    "high_value_prompted": outcome["high_value_prompted"],
                    "ack_code": prev.get("ack_code"),
                },
            )

        if outcome["placed_order"] is not None:
            order_clean = {k: v for k, v in outcome["placed_order"].items() if k != "_is_error"}
            yield _sse("order", order_clean)

        yield _sse(
            "done",
            {
                "conversation_id": conv_id,
                "tool_calls": outcome["tool_call_count"],
                "prompt_tokens": outcome["prompt_tokens"],
                "completion_tokens": outcome["completion_tokens"],
            },
        )

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )
