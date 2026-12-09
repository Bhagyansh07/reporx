# 13 — Testing

Status: 🟢 ACTIVE. A task is not done until its tests exist and pass.

## 1. Test pyramid

| Layer | Tool | Scope | Target |
|-------|------|-------|--------|
| Unit | pytest | services: audit, proof, redact, bundle, planner | fast, no network |
| API | pytest + httpx | routers, auth, RBAC, error codes | every endpoint |
| DB | pytest + test Postgres | RLS isolation, migrations | 2 tenants |
| Security | pytest | zip-slip, bomb, taint, secret redaction, deps | adversarial fixtures |
| Frontend unit | Vitest | lib parsing, formatters | pure functions only |
| E2E | Playwright | landing → run → proof → tamper → export | 3 golden paths |
| Manual | script | demo dry run | once per milestone |

No test may hit a real provider. Use fixtures under `backend/tests/fixtures/`.

## 2. Golden paths (must pass before demo)

1. **Clean run**: create project → clarify → spec → run → 12 nodes pass → proof ≥ 80 → export → verify true.
2. **Blocked run**: malicious README → import quarantined → run blocked at security gate → no proof issued.
3. **Tamper**: open audit → tamper one row → verify false → restore → verify true.
4. **Fallback**: kill primary provider → chain falls through → run still completes → usage log shows fallback.
5. **Isolation**: tenant A creates run, tenant B lists runs → 0 rows.

## 3. Required unit tests

- `audit.append` produces deterministic hash given `(prev_hash, payload)`.
- `audit.verify` fails on reordered seq, edited payload, broken prev_hash.
- `proof.compute` weights sum to 100 and clamp at 0..100.
- `proof` blocks when any `critical`/`high` finding or secret present.
- `redact` removes `sk-`, `ghp_`, `AKIA`, JWT, and generic 32+ char high-entropy strings.
- `bundle.export` then `bundle.verify` round-trips; a byte edit fails.
- ZIP safety: `../../evil`, symlink, 100:1 bomb, encrypted entry all rejected.
- Taint: "ignore previous instructions" quarantines.
- Dependency check: typo-near-existing name marked `suspicious`.
- Planner: invalid model JSON → schema validation error → template fallback used.
- LLM chain: 500 then 200 → second provider serves, one `api_calls` row per attempt.
- Circuit breaker: 5 fails → open → no call for 5 min.

## 4. Contract tests

Each endpoint asserts: status code, error envelope shape, tenant filtering, role enforcement.

Matrix: owner / editor / viewer × allow / deny for the 7 RBAC rows in `10_SECURITY.md`.

## 5. Frontend checks

- `npx tsc --noEmit` clean.
- No `any` in `lib/`.
- Every fetch has a timeout and an error branch.
- Every empty state renders without data.
- Accessibility: keyboard-only pass on workspace, focus visible, `aria-label` on icon buttons.

## 6. Performance checks

- Landing Lighthouse ≥ 90 perf, ≥ 95 a11y.
- API p95 < 300ms for non-AI endpoints (local, seeded data).
- 100-node graph renders < 200ms.

## 7. CI gate

`pytest --cov=app --cov-fail-under=70`, `ruff check`, `ruff format --check`, `bandit -ll`, `npm run lint`, `tsc`, `npm run build`. A red gate blocks merge.

## 8. Test data

Synthetic only. Fixtures: `clean_zip`, `malicious_readme`, `vulnerable_app`, `secret_leak`, `typosquat_package`, `large_repo`. Never a real user repo.

## 9. Local UI smoke gate (import -> map -> explorer -> AI)

`scripts/smoke_ui_import_map.py` drives a real Chromium through the P0 demo flow.
It is a local gate, not a CI job: it needs live services and a real public
GitHub import, which would make every PR depend on the network and a database.

Prereqs:
- Postgres migrated through the latest Alembic revision and API on `127.0.0.1:8001`
  (Windows: selector event loop; Proactor breaks psycopg async).
- Next dev on `localhost:3000` started with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8001`
  and backend `CORS_ORIGINS` including the UI origin.
- Playwright Chromium installed (or set `REPORX_CHROME_PATH`).

Run:
- `npm run smoke:ui` (or `python scripts/smoke_ui_import_map.py`).
- Env: `REPORX_UI_BASE` and `REPORX_SMOKE_REPO`; optional `REPORX_CHROME_PATH`.

Asserts: demo sign-in, real GitHub import, progress to a non-empty System Map,
node inspector -> "Open in Code Explorer", honest AI fallback label, and that the
selected project survives a reload. A quarantined ZIP variant additionally
asserts the quarantine banner/advisory renders, the toast survives map open, the
graph still renders, and the raw secret never appears in the DOM.

Do not treat a skipped smoke as a pass: record the node/edge counts and result.

## 10. Provider adapters

No adapter test may call a real provider. Local models are tested against a
loopback fake server (`backend/tests/test_llm_ollama.py` covers probe, prompt
forwarding, token counts, and honest fallback when the endpoint is down). Cloud
adapters stay covered by keyless tests that assert the router skips them rather
than inventing a response.
