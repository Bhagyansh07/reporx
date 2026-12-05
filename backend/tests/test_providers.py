"""Provider registry, key encryption, API mesh and router tests (Milestone 7)."""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.core.config import clear_settings_cache, get_settings
from app.core.crypto import decrypt_secret, encrypt_secret, key_last4
from app.core.security import mint_demo_token
from app.db.session import reset_database_state
from app.main import create_app
from app.services.providers import (
    CircuitBreaker,
    choose_tier,
    estimate_cost,
    reset_breaker,
    resolve_chain,
    template_completion,
)

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")
KEY = "AIzaSyTestProviderKey0123456789"
TABLE = "gemini"


TEST_PROVIDER_SECRET = "test-provider-secret"  # noqa: S105 - local test secret


def _make_client(
    *, database_url: str | None = None, provider_secret: str | None = None
) -> TestClient:
    os.environ["APP_ENV"] = "test"
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["WORKER_INLINE"] = "true"
    os.environ["PROVIDER_KEY_SECRET"] = (
        TEST_PROVIDER_SECRET if provider_secret is None else provider_secret
    )
    os.environ["GEMINI_API_KEY"] = ""
    os.environ["GROQ_API_KEY"] = ""
    os.environ["OPENROUTER_API_KEY"] = ""
    os.environ["OLLAMA_BASE_URL"] = ""
    os.environ["GITHUB_TOKEN"] = ""
    os.environ["RESEND_API_KEY"] = ""
    os.environ["VERCEL_TOKEN"] = ""
    if database_url is not None:
        os.environ["DATABASE_URL"] = database_url
    clear_settings_cache()
    reset_database_state()
    reset_breaker()
    get_settings()
    return TestClient(create_app())


def _auth(user_id: uuid.UUID, email: str, *, tenant_id: uuid.UUID | None = None) -> dict[str, str]:
    token = mint_demo_token(user_id=user_id, email=email, tenant_id=tenant_id)
    return {"Authorization": f"Bearer {token}"}


def _db_url() -> str:
    assert TEST_DB
    return TEST_DB.replace("postgresql+psycopg://", "postgresql://")


def _cleanup(*, tenant_ids: list[uuid.UUID], user_ids: list[uuid.UUID]) -> None:
    if not TEST_DB:
        return
    with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
        cur.execute(
            "delete from memberships where tenant_id = any(%s) or user_id = any(%s)",
            (tenant_ids, user_ids),
        )
        cur.execute("delete from provider_keys where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from api_calls where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from api_slots where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from llm_usage where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from projects where tenant_id = any(%s)", (tenant_ids,))
        cur.execute("delete from tenants where id = any(%s)", (tenant_ids,))
        cur.execute("delete from profiles where id = any(%s)", (user_ids,))
        conn.commit()


def _tenant_for(client: TestClient, user_id: uuid.UUID, email: str) -> uuid.UUID:
    r = client.get("/api/tenants/current", headers=_auth(user_id, email))
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


def test_providers_keyless_works_without_keys() -> None:
    user = uuid.uuid4()
    with _make_client(database_url="") as client:
        headers = _auth(user, "providers-nodb@example.test")

        providers = client.get("/api/providers", headers=headers)
        assert providers.status_code == 200, providers.text
        body = providers.json()
        assert {item["name"] for item in body} == {
            "gemini",
            "groq",
            "openrouter",
            "ollama",
        }
        assert all(item["has_key"] is False for item in body)
        statuses = {item["name"]: item["status"] for item in body}
        # Ollama has no key and no explicit endpoint here, so it is honestly
        # "unconfigured"; the cloud providers fall back to the demo template.
        assert statuses == {
            "gemini": "mock",
            "groq": "mock",
            "openrouter": "mock",
            "ollama": "unconfigured",
        }
        assert all(item["fallback"] for item in body)

        usage = client.get("/api/providers/usage?period=7d", headers=headers)
        assert usage.status_code == 200, usage.text
        assert usage.json()["tokens_in"] == 0
        assert usage.json()["period"] == "7d"

        apis = client.get("/api/apis", headers=headers)
        assert apis.status_code == 200, apis.text
        assert {item["name"] for item in apis.json()} == {
            "github",
            "supabase",
            "upstash",
            "sentry",
            "resend",
            "vercel",
        }
        assert all(item["fallback"] for item in apis.json())

        test = client.post("/api/providers/gemini/test", headers=headers)
        assert test.status_code == 200, test.text
        assert test.json()["ok"] is True
        assert test.json()["simulated"] is True

        api_test = client.post("/api/apis/github/test", headers=headers)
        assert api_test.status_code == 200, api_test.text
        assert api_test.json()["simulated"] is True

        assert (
            client.post("/api/providers/gemini/key", headers=headers, json={"key": KEY}).status_code
            == 503
        )
        assert client.post("/api/apis/github/kill", headers=headers).status_code == 503
        assert client.post("/api/providers/nope/test", headers=headers).status_code == 404
        assert client.post("/api/apis/nope/test", headers=headers).status_code == 404
        assert (
            client.post(
                "/api/providers/gemini/key", headers=headers, json={"key": "short"}
            ).status_code
            == 422
        )


def test_ollama_is_only_live_once_configured_and_probed() -> None:
    user = uuid.uuid4()
    with _make_client(database_url="") as client:
        headers = _auth(user, "providers-ollama@example.test")

        body = client.get("/api/providers", headers=headers).json()
        ollama = next(item for item in body if item["name"] == "ollama")
        assert ollama["status"] == "unconfigured"
        assert ollama["key_ref"] is None
        assert ollama["simulated"] is True

        # An explicit endpoint is real even in demo mode, but it stays
        # "configured" until a probe succeeds; it is never labelled simulated.
        os.environ["OLLAMA_BASE_URL"] = "http://127.0.0.1:11434"
        clear_settings_cache()
        reset_breaker()
        body = client.get("/api/providers", headers=headers).json()
        ollama = next(item for item in body if item["name"] == "ollama")
        assert ollama["status"] == "configured"
        assert ollama["key_ref"] == "local://ollama"
        assert ollama["simulated"] is False


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_provider_keys_mesh_usage_and_rbac() -> None:
    owner = uuid.uuid4()
    viewer = uuid.uuid4()
    editor = uuid.uuid4()
    other = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB) as client:
            tenant = _tenant_for(client, owner, "providers-owner@example.test")
            other_tenant = _tenant_for(client, other, "providers-other@example.test")
            tenant_ids.extend([tenant, other_tenant])
            headers = _auth(owner, "providers-owner@example.test", tenant_id=tenant)

            for user, email, role in (
                (viewer, "providers-viewer@example.test", "viewer"),
                (editor, "providers-editor@example.test", "editor"),
            ):
                added = client.post(
                    "/api/tenants/current/members",
                    headers=headers,
                    json={"email": email, "role": role, "user_id": str(user)},
                )
                assert added.status_code == 201, added.text

            before = client.get("/api/providers", headers=headers).json()
            assert all(item["has_key"] is False for item in before)

            stored = client.post(
                "/api/providers/gemini/key",
                headers=headers,
                json={"key": KEY, "label": "demo"},
            )
            assert stored.status_code == 200, stored.text
            assert stored.json()["has_key"] is True
            assert stored.json()["key_last4"] == KEY[-4:]
            assert KEY not in stored.text

            providers = client.get("/api/providers", headers=headers).json()
            gemini = next(item for item in providers if item["name"] == "gemini")
            assert gemini["has_key"] is True
            assert gemini["status"] == "live"
            assert gemini["key_last4"] == KEY[-4:]
            assert KEY not in str(providers)

            other_headers = _auth(other, "providers-other@example.test", tenant_id=other_tenant)
            other_providers = client.get("/api/providers", headers=other_headers).json()
            other_gemini = next(item for item in other_providers if item["name"] == "gemini")
            assert other_gemini["has_key"] is False
            assert other_gemini["status"] == "mock"

            # Ciphertext at rest is AES-GCM, never the plaintext key.
            with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
                cur.execute(
                    "select key_ciphertext, key_last4, label, status from provider_keys "
                    "where tenant_id = %s and provider = %s",
                    (tenant, TABLE),
                )
                blob, last4, label, status = cur.fetchone()
            assert bytes(blob).startswith(b"RXK1")
            assert KEY.encode() not in bytes(blob)
            assert last4 == KEY[-4:]
            assert label == "demo"
            assert status == "active"
            assert decrypt_secret(bytes(blob), "test-provider-secret") == KEY

            viewer_headers = _auth(viewer, "providers-viewer@example.test", tenant_id=tenant)
            editor_headers = _auth(editor, "providers-editor@example.test", tenant_id=tenant)
            assert client.get("/api/providers", headers=viewer_headers).status_code == 200
            assert (
                client.post(
                    "/api/providers/gemini/key",
                    headers=viewer_headers,
                    json={"key": "viewer-key-12345"},
                ).status_code
                == 403
            )
            assert (
                client.post("/api/providers/gemini/test", headers=viewer_headers).status_code == 403
            )
            assert (
                client.post("/api/providers/gemini/test", headers=editor_headers).status_code == 200
            )

            with psycopg.connect(_db_url()) as conn, conn.cursor() as cur:
                for provider, model, tin, tout, cost in (
                    ("gemini", "gemini-2.0-flash", 100, 50, 1.5),
                    ("groq", "llama-3.3-70b-versatile", 200, 100, 2.5),
                ):
                    cur.execute(
                        "insert into llm_usage "
                        "(tenant_id, provider, model, tokens_in, tokens_out, cost_usd, "
                        "latency_ms, ok) values (%s, %s, %s, %s, %s, %s, %s, true)",
                        (tenant, provider, model, tin, tout, cost, 12),
                    )
                cur.execute(
                    "insert into llm_usage "
                    "(tenant_id, provider, model, tokens_in, tokens_out, cost_usd, latency_ms, ok) "
                    "values (%s, 'gemini', 'gemini-1.5-pro', 999, 999, 9.9, 10, true)",
                    (other_tenant,),
                )
                conn.commit()

            usage = client.get("/api/providers/usage?period=24h", headers=headers)
            assert usage.status_code == 200, usage.text
            summary = usage.json()
            assert summary["tokens_in"] == 300
            assert summary["tokens_out"] == 150
            assert summary["cost_usd"] == 4.0
            assert len(summary["by_model"]) == 2
            assert {item["model"] for item in summary["by_model"]} == {
                "gemini-2.0-flash",
                "llama-3.3-70b-versatile",
            }

            apis = client.get("/api/apis", headers=headers).json()
            github = next(item for item in apis if item["name"] == "github")
            assert github["status"] == "mock"
            tested = client.post("/api/apis/github/test", headers=editor_headers)
            assert tested.status_code == 200, tested.text
            assert tested.json()["simulated"] is True

            assert client.post("/api/apis/github/kill", headers=editor_headers).status_code == 403
            assert client.post("/api/apis/github/kill", headers=viewer_headers).status_code == 403
            killed = client.post("/api/apis/github/kill", headers=headers)
            assert killed.status_code == 200, killed.text
            assert killed.json()["status"] == "down"

            after_kill = client.get("/api/apis", headers=headers).json()
            github = next(item for item in after_kill if item["name"] == "github")
            assert github["status"] == "down"
            blocked = client.post("/api/apis/github/test", headers=editor_headers)
            assert blocked.status_code == 200
            assert blocked.json()["ok"] is False
            assert "fallback" in blocked.json()["note"]

            other_apis = client.get("/api/apis", headers=other_headers).json()
            other_github = next(item for item in other_apis if item["name"] == "github")
            assert other_github["status"] == "mock"

            restored = client.post("/api/apis/github/restore", headers=headers)
            assert restored.status_code == 200, restored.text
            assert restored.json()["status"] == "mock"

            revoked = client.delete("/api/providers/gemini/key", headers=headers)
            assert revoked.status_code == 200, revoked.text
            assert revoked.json()["revoked"] is True
            assert revoked.json()["has_key"] is False
            providers = client.get("/api/providers", headers=headers).json()
            gemini = next(item for item in providers if item["name"] == "gemini")
            assert gemini["has_key"] is False
            assert gemini["status"] == "mock"
    finally:
        _cleanup(
            tenant_ids=tenant_ids,
            user_ids=[owner, viewer, editor, other],
        )


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
def test_key_storage_requires_provider_secret() -> None:
    owner = uuid.uuid4()
    tenant_ids: list[uuid.UUID] = []
    try:
        with _make_client(database_url=TEST_DB, provider_secret="") as client:
            tenant = _tenant_for(client, owner, "providers-nosecret@example.test")
            tenant_ids.append(tenant)
            headers = _auth(owner, "providers-nosecret@example.test", tenant_id=tenant)
            response = client.post(
                "/api/providers/gemini/key",
                headers=headers,
                json={"key": KEY},
            )
            assert response.status_code == 503, response.text
            assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
            assert "PROVIDER_KEY_SECRET" in response.json()["error"]["message"]
    finally:
        _cleanup(tenant_ids=tenant_ids, user_ids=[owner])


def test_circuit_breaker_and_router_chain() -> None:
    circuit = CircuitBreaker()
    now = 1_000.0
    for index in range(4):
        circuit.record_failure("gemini", now=now + index)
    assert not circuit.is_open("gemini", now=now + 4)
    circuit.record_failure("gemini", now=now + 4)
    assert circuit.is_open("gemini", now=now + 4)
    assert resolve_chain("fast", circuit=circuit, now=now + 4)[0] == "groq"
    assert resolve_chain("fast", circuit=circuit, now=now + 4)[-1] == "template"
    assert "gemini" not in resolve_chain("strong", circuit=circuit, now=now + 4)
    assert not circuit.is_open("gemini", now=now + 4 + 301)
    assert resolve_chain("fast", circuit=circuit, now=now + 4 + 301)[0] == "gemini"

    circuit.record_failure("groq", now=now)
    circuit.record_success("groq")
    assert not circuit.is_open("groq", now=now)

    assert choose_tier(files_touched=1, prior_failures=0) == "fast"
    assert choose_tier(files_touched=3) == "strong"
    assert choose_tier(files_touched=1, prior_failures=2) == "strong"
    assert resolve_chain("fast")[0] == "gemini"
    assert resolve_chain("strong")[0] == "gemini"
    assert "groq" not in resolve_chain("strong")

    assert (
        template_completion("hello   world")
        == "Template response (no provider called): hello world"
    )
    assert estimate_cost("gemini", "gemini-1.5-pro", 1000, 500) > 0
    assert estimate_cost("ollama", "llama3.2", 1000, 500) == 0
    assert estimate_cost("template", "template", 1000, 500) == 0


def test_provider_key_crypto_roundtrip_and_tamper() -> None:
    blob = encrypt_secret(KEY, "unit-test-secret")
    assert blob.startswith(b"RXK1")
    assert KEY.encode() not in blob
    assert decrypt_secret(blob, "unit-test-secret") == KEY
    assert key_last4(KEY) == KEY[-4:]
    with pytest.raises(ValueError):
        decrypt_secret(blob, "wrong-secret")
    tampered = blob[:-1] + bytes([blob[-1] ^ 0x01])
    with pytest.raises(ValueError):
        decrypt_secret(tampered, "unit-test-secret")
