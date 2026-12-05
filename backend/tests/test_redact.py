from __future__ import annotations

from app.core.redact import REDACTED, redact


def test_redacts_provider_keys() -> None:
    text = "key=sk-abcdefghijklmnop1234 and ghp_abcdefghijklmnopqrstuvwxyz0123"
    cleaned = redact(text)
    assert "sk-abcdefghijklmnop1234" not in cleaned
    assert "ghp_abcdefghijklmnopqrstuvwxyz0123" not in cleaned
    assert REDACTED in cleaned


def test_redacts_bearer_and_jwt() -> None:
    text = (
        "Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456 "
        "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop"
    )
    cleaned = redact(text)
    assert "abcdefghijklmnopqrstuvwxyz123456" not in cleaned
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned


def test_leaves_ordinary_text_alone() -> None:
    text = "readiness 86/100, 2 high, 4 medium, 0 secrets"
    assert redact(text) == text
