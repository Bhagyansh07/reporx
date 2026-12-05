"""Request id + access log middleware, plus the payload size cap."""

from __future__ import annotations

import hmac
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.config import get_settings
from app.core.errors import error_body
from app.core.logging import get_logger, request_id_var

logger = get_logger("reporx.http")

MAX_JSON_BYTES = 1_048_576  # brain/07_API_CONTRACT.md §5
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Baseline response headers; HSTS only outside demo/test."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        settings = get_settings()
        if settings.app_env == "production" and not settings.demo_mode:
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        return response


class BodySizeLimitMiddleware(BaseHTTPMiddleware):
    """Reject oversized bodies before they reach a handler.

    Only `Content-Length` is checked. Chunked bodies are still bounded by the
    server and by the import reader's own 25MB guard.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        raw = request.headers.get("content-length")
        if raw and request.method in {"POST", "PATCH", "PUT"}:
            try:
                length = int(raw)
            except ValueError:
                length = 0
            content_type = request.headers.get("content-type", "")
            if content_type.startswith("multipart/form-data"):
                limit = MAX_UPLOAD_BYTES
                code = "IMPORT_REJECTED"
                message = "Uploads are limited to 25MB in this demo."
            else:
                limit = MAX_JSON_BYTES
                code = "VALIDATION"
                message = "JSON bodies are limited to 1MB."
            if length > limit:
                return JSONResponse(
                    status_code=413,
                    content=error_body(code, message),
                )
        return await call_next(request)


class OriginLockMiddleware(BaseHTTPMiddleware):
    """Reject requests that bypass Cloudflare when an origin secret is set.

    Cloudflare adds `X-Origin-Secret` with a transform rule. `/api/health` is
    exempt so Render's own health probe and the warm-up cron still work.
    """

    EXEMPT_PATHS = frozenset({"/api/health"})

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        secret = get_settings().origin_shared_secret
        if not secret or request.url.path in self.EXEMPT_PATHS:
            return await call_next(request)
        provided = request.headers.get("x-origin-secret", "")
        if not hmac.compare_digest(provided, secret):
            return JSONResponse(
                status_code=403,
                content=error_body("FORBIDDEN", "Direct origin access is disabled."),
            )
        return await call_next(request)


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        incoming = request.headers.get("x-request-id")
        request_id = incoming if incoming and len(incoming) <= 64 else uuid.uuid4().hex
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 1)
            logger.info(
                "%s %s",
                request.method,
                request.url.path,
                extra={
                    "status": getattr(locals().get("response", None), "status_code", 500),
                    "duration_ms": duration_ms,
                },
            )
            request_id_var.reset(token)
        response.headers["x-request-id"] = request_id
        return response
