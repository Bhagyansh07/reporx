from app.core.config import clear_settings_cache
from app.services.github_integration import analyze_pr_changes, verify_webhook_signature


def test_analyze_pr_changes_detects_risky_added_lines():
    pr = {
        "changed_files": [
            {
                "filename": "app.py",
                "patch": """@@
+import os
+os.system(user_input)
+print('debug')
+requests.get('http://example.com')
""",
            },
            {
                "filename": "secrets.txt",
                "patch": """@@
+API_KEY=AIzaSyA123456789012345678901234567890
""",
            },
        ]
    }
    out = analyze_pr_changes(pr)
    assert out["status"] == "block"
    assert out["summary"]["total"] >= 3
    assert out["merge_guard"]["recommendation"] == "block"
    assert out["merge_guard"]["simulated"] is False


def test_verify_webhook_signature_false_without_secret(monkeypatch):
    monkeypatch.delenv("GITHUB_WEBHOOK_SECRET", raising=False)
    clear_settings_cache()
    assert verify_webhook_signature(b"{}", "sha256=abc") is False


def test_verify_webhook_signature_accepts_valid_hmac(monkeypatch):
    monkeypatch.setenv("GITHUB_WEBHOOK_SECRET", "topsecret")
    clear_settings_cache()
    import hashlib
    import hmac

    body = b'{"action":"opened"}'
    sig = "sha256=" + hmac.new(b"topsecret", body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, sig) is True
    assert verify_webhook_signature(body, "sha256=deadbeef") is False
