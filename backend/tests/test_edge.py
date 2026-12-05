"""Edge security tests: Turnstile, AI Gateway config, admin gating (Milestone 9)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache
from app.services.edge import (
    bundle_storage_backend,
    edge_status,
    gateway_provider_url,
    is_platform_admin,
    verify_turnstile,
)


@pytest.fixture(autouse=True)
def _fresh_settings():
    clear_settings_cache()
    yield
    clear_settings_cache()


def test_edge_status_is_honest_without_cloudflare(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("TURNSTILE_SECRET", "")
    monkeypatch.setenv("TURNSTILE_SITE_KEY", "")
    monkeypatch.setenv("CLOUDFLARE_AI_GATEWAY_URL", "")
    monkeypatch.setenv("CLOUDFLARE_R2_BUCKET", "")
    monkeypatch.setenv("ADMIN_EMAILS", "")
    clear_settings_cache()

    status = edge_status()
    assert status["mode"] == "demo"
    assert status["turnstile"]["enabled"] is False
    assert status["turnstile"]["behavior"] == "demo-bypass"
    assert status["ai_gateway"]["enabled"] is False
    assert status["r2"]["enabled"] is False
    assert status["access"]["enabled"] is False
    assert status["waf"]["verified"] is False
    assert "server config" in status["honesty"]


def test_meta_config_exposes_edge_and_limits(client: TestClient) -> None:
    response = client.get("/api/meta/config")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["edge"]["turnstile"]["behavior"] in {"demo-bypass", "live", "off"}
    assert body["limits"]["requests_per_minute"] >= 1
    assert body["limits"]["runs_per_hour"] >= 1
    assert body["limits"]["imports_per_hour"] >= 1
    assert body["storage"] in {"inline", "supabase", "r2"}
    assert len(body["llm_providers"]) == 4
    assert len(body["service_slots"]) == 6
    # Env var *names* may appear in explanatory notes; values must never appear.
    assert "gsk_" not in response.text
    assert "AIza" not in response.text

    edge = client.get("/api/meta/edge")
    assert edge.status_code == 200
    assert "turnstile" in edge.json()
    assert edge.json()["waf"]["verified"] is False


@pytest.mark.asyncio
async def test_turnstile_demo_bypass_is_labelled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("TURNSTILE_SECRET", "")
    clear_settings_cache()
    result = await verify_turnstile(None)
    assert result["passed"] is True
    assert result["simulated"] is True
    assert result["configured"] is False
    assert "demo" in result["note"].lower()


@pytest.mark.asyncio
async def test_turnstile_fails_closed_in_production_without_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.setenv("TURNSTILE_SECRET", "")
    clear_settings_cache()
    result = await verify_turnstile(None)
    assert result["passed"] is False
    assert result["simulated"] is False
    assert "not configured" in result["note"].lower()


@pytest.mark.asyncio
async def test_turnstile_requires_token_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TURNSTILE_SECRET", "turnstile-test-secret")
    clear_settings_cache()
    result = await verify_turnstile("")
    assert result["passed"] is False
    assert result["configured"] is True
    assert "missing" in result["note"].lower()


def test_gateway_and_storage_helpers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLOUDFLARE_AI_GATEWAY_URL", "https://gateway.example/v1/acct/gw/")
    monkeypatch.setenv("SUPABASE_URL", "")
    clear_settings_cache()
    assert gateway_provider_url("gemini") == "https://gateway.example/v1/acct/gw/gemini"
    assert bundle_storage_backend() == "inline"

    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co")
    clear_settings_cache()
    assert bundle_storage_backend() == "supabase"

    monkeypatch.setenv("CLOUDFLARE_R2_BUCKET", "reporx-bundles")
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "https://r2.example")
    monkeypatch.setenv("CLOUDFLARE_R2_ACCESS_KEY_ID", "test-access")
    monkeypatch.setenv("CLOUDFLARE_R2_SECRET_ACCESS_KEY", "test-secret")
    clear_settings_cache()
    assert bundle_storage_backend() == "r2"
    assert edge_status()["r2"]["enabled"] is True


def test_platform_admin_is_email_based(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_EMAILS", "Boss@Example.test, ops@example.test")
    clear_settings_cache()
    assert is_platform_admin("boss@example.test") is True
    assert is_platform_admin("ops@example.test") is True
    assert is_platform_admin("random@example.test") is False
    assert is_platform_admin(None) is False
