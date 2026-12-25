"""Rate limiting tests (Milestone 8: 60/min, 10 runs/hour, 5 imports/hour)."""

from __future__ import annotations

import os
import uuid
from types import SimpleNamespace

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core import ratelimit
from app.core.config import clear_settings_cache
from app.core.ratelimit import SlidingWindowLimiter, reset_rate_limits
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def test_sliding_window_limiter_allows_then_blocks() -> None:
    limiter = SlidingWindowLimiter()
    now = 1_000.0
    for index in range(3):
        allowed, retry = limiter.check(
            "unit", "tenant", limit=3, window_seconds=60, now=now + index
        )
        assert allowed is True
        assert retry == 0

    allowed, retry = limiter.check("unit", "tenant", limit=3, window_seconds=60, now=now + 3)
    assert allowed is False
    assert retry >= 1

    # Window rolls forward.
    allowed, _ = limiter.check("unit", "tenant", limit=3, window_seconds=60, now=now + 61)
    assert allowed is True
    assert limiter.bucket_count() == 1


def test_retry_after_rounds_up_only_when_needed() -> None:
    limiter = SlidingWindowLimiter()
    assert limiter.check("unit", "tenant", limit=1, window_seconds=60, now=1000) == (True, 0)
    assert limiter.check("unit", "tenant", limit=1, window_seconds=60, now=1030) == (False, 30)
    assert limiter.check("unit", "tenant", limit=1, window_seconds=60, now=1059.25) == (False, 1)
    assert limiter.check("unit", "tenant", limit=1, window_seconds=60, now=1060) == (True, 0)


def test_limiter_samples_clock_under_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    limiter = SlidingWindowLimiter()

    def clock() -> float:
        assert limiter._lock.locked()
        return 1000.0

    monkeypatch.setattr(ratelimit, "time", SimpleNamespace(monotonic=clock))
    assert limiter.check("unit", "tenant", limit=1, window_seconds=60) == (True, 0)


def _make_client(
    *,
    database_url: str = "",
    per_minute: int = 3,
    runs_per_hour: int = 10,
    imports_per_hour: int = 5,
) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "true"
    os.environ["RATE_LIMIT_PER_MINUTE"] = str(per_minute)
    os.environ["RUNS_PER_HOUR"] = str(runs_per_hour)
    os.environ["IMPORTS_PER_HOUR"] = str(imports_per_hour)
    os.environ["DATABASE_URL"] = database_url
    clear_settings_cache()
    reset_database_state()
    reset_rate_limits()
    return TestClient(create_app())


def _auth(user_id: uuid.UUID, email: str, *, tenant_id: uuid.UUID | None = None) -> dict[str, str]:
    token = mint_demo_token(user_id=user_id, email=email, tenant_id=tenant_id)
    return {"Authorization": f"Bearer {token}"}


def _restore() -> None:
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["DATABASE_URL"] = ""
    clear_settings_cache()
    reset_database_state()
    reset_rate_limits()


def test_global_request_limit_returns_429_with_retry_after() -> None:
    user = uuid.uuid4()
    try:
        with _make_client(per_minute=3) as client:
            headers = _auth(user, "ratelimit-global@example.test")
            for _ in range(3):
                response = client.get("/api/providers", headers=headers)
                assert response.status_code == 200, response.text
            blocked = client.get("/api/providers", headers=headers)
            assert blocked.status_code == 429, blocked.text
            assert blocked.json()["error"]["code"] == "RATE_LIMITED"
            assert int(blocked.headers["retry-after"]) >= 1

            # Health is exempt so the warm-up cron never burns the budget.
            assert client.get("/api/health").status_code == 200
    finally:
        _restore()


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_run_quota_is_per_tenant() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    db_url = TEST_DB.replace("postgresql+psycopg://", "postgresql://")
    try:
        with _make_client(database_url=TEST_DB, per_minute=1_000, runs_per_hour=2) as client:
            headers = _auth(owner, "ratelimit-runs@example.test")
            tenant = client.get("/api/tenants/current", headers=headers)
            assert tenant.status_code == 200, tenant.text
            tenant_ids.append(uuid.UUID(tenant.json()["id"]))
            headers = _auth(owner, "ratelimit-runs@example.test", tenant_id=tenant_ids[0])

            project = client.post(
                "/api/projects",
                headers=headers,
                json={"name": "Rate Limit Project"},
            )
            assert project.status_code == 201, project.text
            project_id = project.json()["id"]

            for _ in range(2):
                run = client.post(
                    "/api/runs",
                    headers=headers,
                    json={"project_id": project_id, "brief": "Build a booking app"},
                )
                assert run.status_code == 202, run.text
            blocked = client.post(
                "/api/runs",
                headers=headers,
                json={"project_id": project_id, "brief": "Build a booking app"},
            )
            assert blocked.status_code == 429, blocked.text
            assert blocked.json()["error"]["code"] == "RATE_LIMITED"
    finally:
        _restore()
        if TEST_DB:
            with psycopg.connect(db_url) as conn, conn.cursor() as cur:
                cur.execute("delete from memberships where tenant_id = any(%s)", (tenant_ids,))
                cur.execute("delete from runs where tenant_id = any(%s)", (tenant_ids,))
                cur.execute("delete from projects where tenant_id = any(%s)", (tenant_ids,))
                cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
                cur.execute("delete from profiles where id = %s", (owner,))
                conn.commit()
