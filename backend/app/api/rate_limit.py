"""Lightweight in-memory sliding-window rate limiter.

Why it exists: Protects public endpoints such as `/api/eval/token` from abuse
without requiring Redis or paid infrastructure.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 120, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._hits[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please try again shortly.",
            )
        bucket.append(now)


eval_token_limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60)


def rate_limit_eval_token(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    eval_token_limiter.check(client_ip)
