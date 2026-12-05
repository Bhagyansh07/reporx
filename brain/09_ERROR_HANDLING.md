# 09 — Error Handling

Status: 🟢 ACTIVE.

## 1. Taxonomy

| Class | Example | HTTP | Retry |
|-------|---------|------|-------|
| Auth | missing/expired JWT | 401 | client re-auth |
| Permission | viewer tries deploy | 403 | no |
| Not found | unknown run id | 404 | no |
| Validation | bad brief, bad zip | 422/400 | after fix |
| Conflict | duplicate action | 409 | no |
| Rate limit | too many runs | 429 | after window |
| Provider | LLM 5xx/timeout | 502 | 2x then fallback |
| Scanner | semgrep missing | 503 | 1x then `unavailable` |
| Sandbox | docker missing | 503 | fall to simulated |
| Internal | unhandled | 500 | no |

## 2. Provider chain policy

- 8s timeout per provider, 2 retries with 400ms backoff.
- Circuit breaker: 5 failures in 2 min → `down` for 5 min.
- Fall through the chain, never surface a raw provider error.
- If all providers fail: deterministic template, run continues, UI shows `template fallback`.
- Log `provider, model, latency, status, redacted_error`. Never the prompt or key.

## 3. Worker policy

- Each node runs at most once per `(run_id, key)`; check status before executing.
- Node failure: mark `failed`, write audit event, stop the run unless `continue_on_error`.
- Worker crash: job visibility timeout returns it to the queue; checkpoint `cursor` resumes.
- Cancel: flag checked between nodes, never mid-write.

## 4. Logging

Structured JSON: `ts, level, request_id, tenant_id, run_id, node_key, event, msg`.

Rules:
- No secrets, no full prompts, no PII beyond user id.
- Errors include `code`, `request_id`, `where`.
- Redaction middleware runs before any sink (file, Sentry, response).
- Client gets `request_id` for support.

## 5. User-facing messages

Good: "Gemini key not set. Using template mode, output is labelled."
Bad: "401 Unauthorized".

Good: "This archive contains a path outside the project folder. Import blocked."
Bad: "Invalid zip".

Good: "Sandbox is unavailable on this machine. Checks ran in simulated mode and are labelled."
Bad: "Docker error".

## 6. Frontend handling

- Every fetch has a timeout (10s default, 30s for scans).
- 5xx shows retry with the same request id.
- SSE disconnect → exponential backoff 1s, 2s, 4s, max 15s, resume with `after_seq`.
- Optimistic UI only for toggles, never for run state.

## 7. Tests

- Provider fallback test with a mocked 500.
- Circuit breaker opens and closes.
- Worker crash mid-run resumes without duplicate events.
- Redaction test: seeded secret never appears in captured logs.
- 404/403/409 contract tests.
