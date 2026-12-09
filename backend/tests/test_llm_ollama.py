"""Local Ollama adapter tests. No network beyond 127.0.0.1, no API keys."""

from __future__ import annotations

import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from app.core.config import clear_settings_cache
from app.services.llm import complete, reset_llm_probe
from app.services.providers import reset_breaker


class _OllamaHandler(BaseHTTPRequestHandler):
    prompts: list[dict] = []

    def do_GET(self):  # noqa: N802 - http.server API
        if self.path == "/api/tags":
            self._json({"models": [{"name": "test-model"}]})
        else:
            self.send_error(404)

    def do_POST(self):  # noqa: N802 - http.server API
        length = int(self.headers.get("content-length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        type(self).prompts.append(payload)
        if self.path == "/api/generate":
            self._json(
                {
                    "response": "answer grounded in CITATION-42",
                    "prompt_eval_count": 12,
                    "eval_count": 4,
                }
            )
        else:
            self.send_error(404)

    def _json(self, data: dict) -> None:
        body = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args) -> None:  # silence per-request stderr noise
        return


@pytest.fixture()
def ollama_server(monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), _OllamaHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    _OllamaHandler.prompts = []
    monkeypatch.setenv("OLLAMA_BASE_URL", f"http://127.0.0.1:{server.server_address[1]}")
    monkeypatch.setenv("OLLAMA_MODEL", "test-model")
    monkeypatch.setenv("LLM_MODE", "ollama")
    monkeypatch.setenv("LLM_LIVE", "true")
    clear_settings_cache()
    reset_llm_probe()
    reset_breaker()
    yield
    server.shutdown()
    server.server_close()
    clear_settings_cache()
    reset_llm_probe()
    reset_breaker()


def test_ollama_completion_is_live_and_forwards_the_grounded_prompt(ollama_server):
    prompt = "CTX-MARKER\nanswer using auth.py:3 SECRET-QUESTION"
    result = asyncio.run(complete(None, tenant_id=None, prompt=prompt))

    assert result.provider == "ollama"
    assert result.model == "test-model"
    assert result.simulated is False
    assert result.fallback_used is False
    assert "CITATION-42" in result.text
    assert result.tokens_in == 12
    assert result.tokens_out == 4

    assert _OllamaHandler.prompts, "the adapter must call /api/generate"
    sent = _OllamaHandler.prompts[0]
    assert sent["prompt"] == prompt
    assert sent["model"] == "test-model"
    assert sent["stream"] is False
    assert sent["options"]["temperature"] == 0.2


def test_requested_provider_cannot_expand_configured_providers(ollama_server):
    result = asyncio.run(complete(None, tenant_id=None, prompt="hello", provider_mode="cloud"))

    assert result.provider == "template"
    assert result.simulated is True
    assert not _OllamaHandler.prompts


def test_ollama_down_falls_back_to_the_honest_template(monkeypatch):
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.setenv("LLM_MODE", "ollama")
    monkeypatch.setenv("LLM_LIVE", "true")
    clear_settings_cache()
    reset_llm_probe()
    reset_breaker()

    result = asyncio.run(complete(None, tenant_id=None, prompt="hello"))

    assert result.simulated is True
    assert result.provider == "template"
    assert result.fallback_used is False  # the probe failed, nothing was attempted

    clear_settings_cache()
    reset_llm_probe()
    reset_breaker()
