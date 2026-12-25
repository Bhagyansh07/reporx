"""Sliding-window rate limits (brain/07_API_CONTRACT.md §5).

Two layers:

- `RateLimitMiddleware` protects the whole API with a per-identity request
  budget (default 60/min).
- `rate_limit(...)` is a dependency for narrower quotas (10 runs/hour,
  5 imports/hour). It runs after auth, so the bucket key is the resolved
  tenant, never a client-supplied value.

The store is in-process. Like the circuit breaker, that is deliberate for the
single-instance free-tier demo; a multi-instance deployment should swap the
store for Upstash behind the same interface.
"""

from __future__ import annotations

import hashlib
import math
import threading
import time
from collections import deque
from typing import Annotated

from fastapi import Depends
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.api.deps import get_current_principal
from app.core.config import get_settings
from app.core.errors import ApiError, error_body
from app.schemas.tenancy import Principal

SKIP_PATHS = frozenset({"/", "/api/health", "/api/meta/config", "/api/meta/edge"})
SKIP_PREFIXES = ("/api/docs", "/api/openapi.json", "/api/redoc")


class SlidingWindowLimiter:
    """Count events per (scope, key) inside a rolling window."""

    MAX_WINDOW_SECONDS = 3600.0
    SWEEP_EVERY = 512

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = {}
        self._lock = threading.Lock()
        self._checks = 0

    def _sweep(self, moment: float) -> None:
        cutoff = moment - self.MAX_WINDOW_SECONDS
        stale = [key for key, bucket in self._hits.items() if not bucket or bucket[-1] <= cutoff]
        for key in stale:
            self._hits.pop(key, None)

    def check(
        self,
        scope: str,
        key: str,
        *,
        limit: int,
        window_seconds: float,
        now: float | None = None,
    ) -> tuple[bool, int]:
        """Return `(allowed, retry_after_seconds)`.

        `retry_after_seconds` is 0 when the request is allowed.
        """
        if limit <= 0:
            return True, 0
        bucket_key = (scope, key)
        with self._lock:
            # Sample under the lock so concurrent callers append in timestamp order.
            moment = time.monotonic() if now is None else now
            self._checks += 1
            if self._checks % self.SWEEP_EVERY == 0:
                self._sweep(moment)
            bucket = self._hits.setdefault(bucket_key, deque())
            cutoff = moment - window_seconds
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry = max(1, math.ceil(bucket[0] + window_seconds - moment))
                return False, retry
            bucket.append(moment)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def bucket_count(self) -> int:
        with self._lock:
            return len(self._hits)


limiter = SlidingWindowLimiter()


def reset_rate_limits() -> None:
    limiter.reset()


def _identity(request: Request) -> str:
    """Prefer the bearer token (hashed) so one tenant cannot spend another's quota.

    The raw token is never stored, logged or compared after hashing.
    """
    authorization = request.headers.get("authorization", "")
    if authorization:
        digest = hashlib.sha256(authorization.encode("utf-8")).hexdigest()[:32]
        return f"token:{digest}"
    client = request.client.host if request.client else "unknown"
    return f"ip:{client}"


def _is_skipped(path: str) -> bool:
    if path in SKIP_PATHS:
        return True
    return any(path.startswith(prefix) for prefix in SKIP_PREFIXES)


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        settings = get_settings()
        if (
            not settings.rate_limit_enabled
            or request.method == "OPTIONS"
            or _is_skipped(request.url.path)
        ):
            return await call_next(request)

        allowed, retry_after = limiter.check(
            "http",
            _identity(request),
            limit=settings.rate_limit_per_minute,
            window_seconds=60.0,
        )
        if not allowed:
            return JSONResponse(
                status_code=429,
                content=error_body(
                    "RATE_LIMITED",
                    f"Too many requests. Retry in {retry_after} seconds.",
                ),
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)


def rate_limit(
    scope: str,
    *,
    limit: int | None = None,
    setting: str | None = None,
    window_seconds: float,
):
    """Dependency factory for tenant-scoped quotas.

    Pass `setting` to read the limit from Settings at request time (so tests and
    deployments can override it), or `limit` for a fixed number.
    """

    async def _guard(
        principal: Annotated[Principal, Depends(get_current_principal)],
    ) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return
        effective = getattr(settings, setting) if setting else limit
        if effective is None:
            return
        allowed, retry_after = limiter.check(
            scope,
            str(principal.tenant_id),
            limit=int(effective),
            window_seconds=window_seconds,
        )
        if not allowed:
            raise ApiError(
                "RATE_LIMITED",
                f"Rate limit reached for {scope}. Retry in {retry_after} seconds.",
                429,
            )

    return _guard


__all__ = [
    "RateLimitMiddleware",
    "SlidingWindowLimiter",
    "limiter",
    "rate_limit",
    "reset_rate_limits",
]
