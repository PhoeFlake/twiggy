"""Typed Check model returned by every business rule.

Why it exists: Standardizes how rule outcomes (passed, blocked, warning) are
reported across REST responses, MCP tool outputs, and the UI activity trace.
"""

from typing import Literal

from pydantic import BaseModel

CheckStatus = Literal["passed", "blocked", "warning"]


class Check(BaseModel):
    rule: str
    status: CheckStatus
    detail: str
    code: str
