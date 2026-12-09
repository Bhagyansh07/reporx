from __future__ import annotations

from app.core.redact import REDACTED, redact, scan_secrets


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


def test_does_not_redact_type_annotations_or_env_lookups() -> None:
    samples = [
        "  me(token: string): Promise<SessionUser> {",
        "password: Optional[str] = None",
        "const password = process.env.PASSWORD",
        "password = os.environ.get('PASSWORD')",
        "token: str | None = None",
        "password = STRIPE_TEST_SECRET_KEY",
        "password = accountSettingsFallback.password",
    ]
    for text in samples:
        assert redact(text) == text, text


def test_redacts_quoted_assignment_secrets() -> None:
    sample_key = "sk-live-" + "abc123456789012345"
    sample_pw = "correcthorse" + "batterystaple"
    text = f"API_KEY = '{sample_key}'\npassword='{sample_pw}'"
    cleaned = redact(text)
    assert sample_key not in cleaned
    assert sample_pw not in cleaned


def test_redacts_quoted_configuration_keys_without_moving_source_lines() -> None:
    value = "fixture-only" + "-42"
    text = f'{{\n  "password": "{value}",\n  "enabled": true\n}}'
    assert scan_secrets(text) == [(2, "assignment")]
    cleaned = redact(text)
    assert value not in cleaned
    assert len(cleaned.splitlines()) == len(text.splitlines())
    assert '"password": "[REDACTED]"' in cleaned


def test_leaves_action_pin_but_redacts_hash_from_secret_assignment() -> None:
    digest = "a1b2c3d4" * 5
    filename = ".github/workflows/checks.yml"
    text = f"  - uses: actions/checkout@{digest}\n  secret: '{digest}'\n"

    assert scan_secrets(text, source_path=filename) == [(2, "assignment"), (2, "long_hex")]
    assert redact(text, source_path=filename).count(digest) == 1
    assert digest not in redact(text)
