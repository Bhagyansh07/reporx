from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache
from app.core.security import mint_demo_token
from app.main import create_app


def _make_client(*, demo_mode: bool) -> TestClient:
    clear_settings_cache()
    return TestClient(create_app())


def test_demo_token_endpoint_disabled_when_demo_mode_off(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)

    with _make_client(demo_mode=False) as client:
        res = client.post("/api/auth/demo-token", json={"client_id": "public-user"})
    assert res.status_code == 403
    body = res.json()
    assert body["error"]["code"] == "FORBIDDEN"


def test_demo_bearer_rejected_when_demo_mode_off(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)

    token = mint_demo_token(
        user_id=uuid.uuid4(),
        email="demo@example.com",
        secret="reporx-demo-secret-not-for-production",
    )
    with _make_client(demo_mode=False) as client:
        res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401
