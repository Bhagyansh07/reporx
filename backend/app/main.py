"""Application factory.

Run locally:
    uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import api_router
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import (
    BodySizeLimitMiddleware,
    OriginLockMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.ratelimit import RateLimitMiddleware

logger = get_logger("reporx.app")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    logger.info(
        "startup",
        extra={"status": "starting"},
    )
    logger.info(
        "env=%s demo_mode=%s database=%s",
        settings.app_env,
        settings.demo_mode,
        settings.database_configured,
    )
    if settings.sentry_dsn:
        try:
            import sentry_sdk

            sentry_sdk.init(
                dsn=settings.sentry_dsn,
                environment=settings.app_env,
                release=f"reporx@{settings.app_version}",
                traces_sample_rate=0.1,
                send_default_pii=False,
            )
            logger.info("sentry enabled")
        except Exception:  # noqa: BLE001 - observability must not break startup
            logger.warning("sentry init failed; continuing without it")
    yield
    logger.info("shutdown", extra={"status": "stopping"})


def frontend_directory() -> Path | None:
    """Locate a built static UI, if one was shipped with the app.

    No UI directory means the API keeps its JSON root. This keeps the backend
    runnable on its own for tests and API-only deployments.
    """

    settings = get_settings()
    here = Path(__file__).resolve()
    if settings.frontend_dir:
        # An explicit path is authoritative: deployments and tests must be able
        # to pin the UI (or prove there is none) without walking the filesystem.
        candidate = Path(settings.frontend_dir)
        return candidate if (candidate / "index.html").is_file() else None

    candidates: list[Path] = []
    candidates.extend(
        [
            here.parents[2] / "out",  # repo root when running from backend/
            here.parents[1] / "static",  # /app/static in the all-in-one image
            Path.cwd() / "out",
            Path.cwd() / "static",
        ]
    )
    for candidate in candidates:
        try:
            if (candidate / "index.html").is_file():
                return candidate
        except OSError:
            continue
    return None


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Build operations console for AI-generated software.",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    # Last added is outermost. CORS must wrap every response (including 413/429)
    # so the browser can read our own error bodies.
    app.add_middleware(BodySizeLimitMiddleware)
    app.add_middleware(RateLimitMiddleware)
    app.add_middleware(OriginLockMiddleware)
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Request-ID",
            "X-Origin-Secret",
            "X-Turnstile-Token",
        ],
        expose_headers=["X-Request-ID", "Retry-After"],
    )

    install_error_handlers(app)
    app.include_router(api_router, prefix=settings.api_prefix)

    ui_dir = frontend_directory()
    if ui_dir is not None:
        # Mounted last so every /api route above wins. Same-origin means the
        # browser needs no CORS and the deploy is a single URL.
        app.mount("/", StaticFiles(directory=ui_dir, html=True), name="ui")
        logger.info("static ui served from %s", ui_dir)
    else:

        @app.get("/")
        async def root() -> dict[str, object]:
            return {
                "name": settings.app_name,
                "version": settings.app_version,
                "docs": "/api/docs",
                "health": f"{settings.api_prefix}/health",
                "ui": False,
            }

    return app


app = create_app()
