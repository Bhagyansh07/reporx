from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.core.security import mint_demo_token


def test_meta_config_reports_capabilities_without_secrets(client: TestClient) -> None:
    response = client.get("/api/meta/config")
    assert response.status_code == 200
    body = response.json()
    assert body["demo_mode"] is True
    assert "features" in body
    assert "providers" in body
    assert len(body["api_slots"]) == 10
    assert "gemini_api_key" not in response.text
    assert "sk-" not in response.text


def test_demo_analyze_returns_twelve_node_graph(client: TestClient) -> None:
    response = client.post("/api/analyze", json={"prompt": "Build a clinic booking app"})
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "demo"
    assert body["spec"]["app"] == "Clinic Booking"
    nodes = body["graph"]["nodes"]
    assert len(nodes) == 12
    keys = {node["id"] for node in nodes}
    assert {"trigger", "security_gate", "proof", "preview"} <= keys
    assert all(node["status"] == "queued" for node in nodes)


def test_demo_analyze_rejects_empty_prompt(client: TestClient) -> None:
    response = client.post("/api/analyze", json={"prompt": ""})
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION"
    assert body["error"]["request_id"]


def test_audit_chain_is_linked(client: TestClient) -> None:
    response = client.post("/api/audit/demo", json={"event": "operator.notes.added"})
    assert response.status_code == 200
    body = response.json()
    chain = body["chain"]
    assert body["valid"] is True
    assert len(chain) == 6
    assert chain[0]["prev"] == "0" * 64
    for index in range(1, len(chain)):
        assert chain[index]["prev"] == chain[index - 1]["hash"]
    assert all(len(row["hash"]) == 64 for row in chain)


def test_api_slots_are_stable(client: TestClient) -> None:
    user = uuid.uuid4()
    token = mint_demo_token(user_id=user, email="demo-apis@example.test")
    response = client.get("/api/apis", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    slots = response.json()
    # 6 non-model service slots; the other 4 of the 10 API slots are LLM providers.
    assert len(slots) == 6
    assert {slot["name"] for slot in slots} == {
        "github",
        "supabase",
        "upstash",
        "sentry",
        "resend",
        "vercel",
    }
    assert all(slot["fallback"] for slot in slots)
