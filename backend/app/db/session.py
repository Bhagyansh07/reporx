"""Async database engine and health check.

Demo mode must run without a database. If `DATABASE_URL` is unset the engine is
`None` and `/api/health` reports `not_configured` instead of failing.
"""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def normalize_database_url(url: str) -> str:
    """Accept Supabase/Render URLs and force the psycopg (v3) async driver."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def get_engine() -> AsyncEngine | None:
    global _engine
    settings = get_settings()
    if not settings.database_url:
        return None
    if _engine is None:
        db_url = normalize_database_url(settings.database_url)
        # API timestamps are ISO-8601 UTC; keep DB reads in UTC even when the
        # server default timezone is local (the demo cluster runs IST).
        connect_args: dict[str, object] = {"options": "-c timezone=UTC"}
        if ":6543/" in db_url or db_url.endswith(":6543"):
            # Supavisor transaction pooling does not support session-bound prepared statements.
            connect_args["prepare_threshold"] = None
        _engine = create_async_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=4,
            max_overflow=2,
            pool_timeout=15,
            pool_recycle=1800,
            connect_args=connect_args,
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession] | None:
    global _session_factory
    engine = get_engine()
    if engine is None:
        return None
    if _session_factory is None:
        _session_factory = async_sessionmaker(engine, expire_on_commit=False)
    return _session_factory


def reset_database_state() -> None:
    """Clear cached engine/session factory (used by tests)."""
    global _engine, _session_factory
    _engine = None
    _session_factory = None


async def check_database() -> str:
    """Return `ok`, `not_configured`, or `error`."""
    engine = get_engine()
    if engine is None:
        return "not_configured"
    try:
        async with engine.connect() as connection:
            await connection.execute(text("select 1"))
        return "ok"
    except Exception:
        return "error"
