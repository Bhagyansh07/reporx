"""Health endpoint. Used by Render, the warm-up cron, and the demo smoke test."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.db.session import check_database

router = APIRouter()


@router.get("/health")
async def health() -> dict[str, object]:
    settings = get_settings()
    database = await check_database()
    healthy = database in {"ok", "not_configured"}
    return {
        "status": "ok" if healthy else "degraded",
        "service": "reporx",
        "version": settings.app_version,
        "env": settings.app_env,
        "demo_mode": settings.demo_mode,
        "database": database,
        "time": datetime.now(UTC).isoformat(timespec="seconds"),
    }
