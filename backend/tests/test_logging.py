import json
import logging

from app.core.logging import JsonFormatter, request_id_var


def test_json_log_redacts_request_id_and_string_metadata() -> None:
    # Synthetic fixture, never a real provider credential.
    sample = "sk-" + "fixture-only-123456789012345"
    token = request_id_var.set(sample)
    try:
        record = logging.LogRecord("reporx.test", logging.INFO, __file__, 1, "handled", (), None)
        record.event = "example"
        record.node_key = sample
        record.status = 200
        record.duration_ms = 12.5
        raw = JsonFormatter().format(record)
        payload = json.loads(raw)
        assert sample not in raw
        assert payload["request_id"] == "[REDACTED]"
        assert payload["node_key"] == "[REDACTED]"
        assert payload["event"] == "example"
        assert payload["status"] == 200
        assert payload["duration_ms"] == 12.5
    finally:
        request_id_var.reset(token)
