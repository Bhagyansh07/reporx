# 16 — Changelog

Newest first. One entry per finished task or meaningful decision. Keep entries short.

## Format

```
## YYYY-MM-DD — vX.Y.Z
- Added: ...
- Changed: ...
- Fixed: ...
- Removed: ...
```

## 2026-12-07 - v0.16.1 (scanner/intelligence/API foundations)

- Added real scanner adapters (gitleaks/semgrep/osv-scanner + trivy binary/docker fallback) with normalized findings and honest not_run/error status.
- Added SBOM (CycloneDX manifest-based) and static codebase intelligence (Python AST + heuristics, graph/routes/models/symbols with limitations).
- Added AI review endpoint grounded in imported context (deterministic fallback labeled simulated when no LLM configured).
- Added security export/report endpoints (JSON/SARIF/HTML/PDF), finding status patch, scan history/compare (aggregate diff, honest limitation), and trace ingest/list endpoints (real ingested spans only).
- Wired Projects view with intelligence/SBOM/AI review actions; Security view with export/report and runtime/compare notes.
- Verified: backend pytest (DB + keyless) pass, tsc pass, next build pass, demo_check pass.

## 2026-12-07 - v0.16.0 (Phase 0 stabilization: honest scan/proof states)

- Fixed: `security_gate` no longer reports a real scan pass by default; it records scanner/scan evidence as `not_run/simulated` until an actual scan is executed.
- Fixed: proof scoring now requires real scan evidence for the Security check. Missing scan evidence earns 0 (no fake 100/green).
- Fixed: scan results now report scanner status honestly (local builtin-sast + import-metadata gitleaks run; Semgrep/Trivy/OSV-Scanner reported `not_run` when binaries are not configured). Blocked scans mark the gate/run failed.
- Fixed: `/runs/{id}/security/scan` accepts legacy `scope: "run"` (normalized to `full`) for client compatibility.
- Changed: Security/Audit/Build UI labels simulated/demo/local-rule evidence clearly; scan UI shows per-scanner ran/not-run status.
- Verified: `pytest -q tests/test_proof.py tests/test_security.py` PASS (DB env set); full keyless backend suite PASS (97 passed, 39 skipped); `npx tsc --noEmit` PASS; `python -m scripts.demo_check --base-url http://127.0.0.1:8000` PASS.

## 2026-12-05 — v0.15.1 (CI runs the real image; honest LLM status)

- Added: CD `container` job pulls the built image, starts it with Postgres, and smokes health, the served UI, demo sign-in, tenant bootstrap, project creation, a full run (`passed`, 12/12, proof 100), audit chain (51 events), run history and `meta/config`
- Fixed: `sqlalchemy[asyncio]` in `requirements.txt`; the Linux image previously crashed with `ModuleNotFoundError: greenlet`, so migrations and the API could not start
- Fixed: `ollama_configured` is true only when `OLLAMA_BASE_URL` is set explicitly; the localhost dev default is no longer presented as a configured model
- Fixed: the provider list reports Ollama as `unconfigured` without an explicit endpoint and `configured` (unprobed) with one, and the integrations header shows a live badge only when a provider is actually `live`, not merely because live attempts are enabled. A configured local Ollama endpoint is never labelled simulated, and the demo-mode Test button probes it for real.
- Changed: `docker compose` no longer hard-codes `OLLAMA_BASE_URL=http://host.docker.internal:11434`; it is empty unless the operator sets it, so the default compose stack honestly reports Ollama as unconfigured
- Changed: README verification status now records the CI image + runtime smoke as verified; Render deploy and real provider keys remain unverified
- Verified: GitHub Actions runs `47546884722` (main) and `47546888881` (tag) — image build, container start, migrations, UI at `/`, demo flow and audit all green; earlier `47499224353` proved the greenlet fix
- Verified locally: Ollama 0.40.21 with `qwen2.5:0.5b` answered `/api/analyze` as `mode: live` in ~1s; `/api/providers/ollama/test` returned `Reachable` with `simulated: false`

## 2026-12-05 — v0.15.0 (usable product: UI, demo auth, one-URL deploy, Ollama)

- Added: `POST /api/auth/demo-token` + `GET /api/auth/me` (`app/api/routes/auth.py`, `app/schemas/auth.py`); stable per-`client_id` uuid5 identity, real membership when a DB exists, 12h local HS256 token, `403` when `DEMO_MODE=false`
- Added: `GET /api/runs?project_id=&limit=` newest-first run history (`runs.list_runs`)
- Added: `app/services/llm.py` — Ollama → Gemini → Groq → OpenRouter → deterministic template, live-only enrichment labelled honestly; `/meta/config#llm` reports `mode`, `live`, `ollama_configured`, `ollama_model`
- Added: static UI serving — `frontend_directory()` + mount at `/` last, explicit `FRONTEND_DIR` is authoritative, API-only JSON root preserved
- Added: rewritten frontend at the repo root (`app/`, `components/`, `lib/`) — Build, Projects, Integrations, Security and Audit views driven by a typed API client and one workspace provider; dark mission-control design system; demo sign-in held in memory only
- Added: run history in Projects, GitHub/ZIP import flow, Ollama/provider key UI, proof and bundle verification, audit tamper/restore
- Added: root all-in-one `Dockerfile` + `.dockerignore` (Node export stage → FastAPI + `/app/static`), `render.yaml` Blueprint, single-image GHCR CD with UI+health smoke
- Changed: `docker-compose.yml` now runs one `app` service (UI+API on `:8000`) with Postgres/Redis and an optional `ollama` profile; stale React Flow/mock components and `@xyflow/react` removed
- Changed: `next.config.mjs` uses `output: 'export'`, `trailingSlash`, unoptimized images and same-origin API default; `npm run typecheck` added
- Changed: `docs/MASTER_PROMPT.md` §5 and `brain/07_API_CONTRACT.md` document auth, `GET /runs`, `meta.llm`, and membership-derived tenancy
- Changed: README rewritten for self-host, Render deploy, local dev, Ollama and honest verification status
- Fixed: tests pin `FRONTEND_DIR` so a local `out/` no longer changes `/`; `frontend_directory()` covers both “explicit path missing” and “build present”
- Verified: `ruff check` + `ruff format --check` clean; keyless suite passes; DB suite passes against Postgres 16 (`reporx_test`, head `0006`); `npx tsc --noEmit` clean; `npm run build` exports the static UI

## 2026-12-05 — v0.14.0 (Milestone 8 + 9: deploy, demo, edge)

- Added: `app/core/ratelimit.py` — sliding-window limiter, `RateLimitMiddleware` (60 req/min per identity) and `rate_limit()` dependency (10 runs/hour, 5 imports/hour per tenant); 429 with `Retry-After`
- Added: `BodySizeLimitMiddleware` — 413 before the handler for >1MB JSON and >25MB multipart (brain/07_API_CONTRACT.md §5)
- Added: `app/services/edge.py` — Turnstile verify (live / labelled demo bypass / fail-closed), edge status, admin email check, AI Gateway URL helper, storage backend detection
- Added: `GET /meta/edge`; `GET /meta/config` now carries `edge`, `storage`, `limits`, `llm_providers`, `service_slots`
- Added: `GET /admin/tenants` with `app/schemas/admin.py`; gated by `ADMIN_EMAILS` and an owner-only demo fallback; migration `0006_platform_admin` widens RLS reads for the server-set `app.platform_admin` flag (writes stay tenant-scoped)
- Added: `OriginLockMiddleware` — rejects direct-origin calls with 403 when `ORIGIN_SHARED_SECRET` is set; `/api/health` exempt for Render/warm-up
- Added: `SecurityHeadersMiddleware` — `nosniff`, `DENY`, `no-referrer`, Permissions-Policy; HSTS only in production
- Added: Turnstile guard on both import POSTs; demo bypass is labelled, production without a secret denies
- Added: `scripts/seed.py` (3 idempotent demo projects + specs) and `scripts/demo_check.py` (keyless smoke run, PASS/FAIL per surface)
- Added: `backend/Dockerfile`, `docker-entrypoint.sh` (migrations then uvicorn), `.dockerignore`, root `docker-compose.yml`
- Added: `.github/workflows/ci.yml`, `cd.yml`, `warmup.yml`, `nightly.yml`; SPA/API smoke polling and optional Render/Vercel deploy hooks
- Added: tests `test_ratelimit.py`, `test_edge.py`, `test_admin.py`, `test_seed.py`, `test_middleware.py`; `test_rls_integration.py` now proves the platform-admin flag widens reads but not writes
- Changed: SSE response headers are `no-cache, no-transform` with `X-Accel-Buffering: no` and `nosniff`
- Changed: middleware order is CORS -> security headers -> request id -> origin lock -> rate limit -> body cap, so 413/429 responses keep CORS and request ids
- Changed: `mint_demo_token` accepts `app_role`; demo principal role follows it
- Changed: the 10 API slots are now 4 LLM providers + 6 services (Ollama in, Cloudflare stays edge-only)
- Changed: `security_policies` JSONB defaults now match migration `0005`, so `alembic check` reports no drift; CI runs it
- Changed: Next.js `15.1.6` -> `15.5.29` (CVE-2025-66478); `npm run build` passes
- Fixed: Turnstile no longer treats the bearer token as a bot token (only `X-Turnstile-Token`)
- Fixed: rate-limit store sweeps stale buckets; size guard test payload; docs checkbox/ADR counts
- Verified: 96 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff clean; `npx tsc --noEmit` and `npm run build` pass
- Verified: one keyless `scripts/demo_check` run against a local uvicorn passed all 8 surfaces
- Not done (needs keys/console): live Render/Vercel/Supabase/Upstash deploy, Cloudflare WAF/Access/R2 evidence, AI Gateway actually in the call path

## 2026-12-05 — v0.13.0 (Milestone 7: providers and API mesh)

- Added: `app/core/crypto.py` — AES-GCM (nonce-prefixed `RXK1`) for provider keys, key derived from `PROVIDER_KEY_SECRET`; no demo fallback key
- Added: `app/services/providers.py` — 4 LLM providers + 6 service slots, deterministic fallback chains, in-memory circuit breaker, usage/cost ledger
- Added: `GET /providers`, `POST/DELETE /providers/{name}/key`, `POST /providers/{name}/test`; keys are owner-only, only `key_last4` is returned
- Added: `GET /providers/usage?period=` with totals and per-model rows from `llm_usage`
- Added: `GET /apis`, `POST /apis/{name}/test`, `POST /apis/{name}/kill`, `POST /apis/{name}/restore`; mesh actions persist in `api_slots`/`api_calls`
- Added: fast/strong tier routing, escalation at 3+ files or 2 failures, template fallback so the demo never depends on a provider
- Changed: `GET /apis` is now the authenticated service mesh endpoint (replaces the public demo list in `routes/demo.py`)
- Changed: `config.py` now reads optional `RESEND_API_KEY` and `VERCEL_TOKEN`; `requirements.txt` pins `cryptography`
- Fixed: provider/key errors never echo the submitted key, request URL or ciphertext
- Verified: 73 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff clean

## 2026-12-05 — v0.12.0 (Milestone 6: security gate)

- Added: `app/services/security.py` — deterministic secret, SAST, dependency and RLS checks over the imported fixture tree; no external scanner binary required
- Added: `POST /runs/{id}/security/scan` (editor) writes `scans` + `security_findings`, maps each finding to `file:line` and a graph node, and blocks the run on critical/high or any secret
- Added: `GET /runs/{id}/security/findings?severity=`, `GET /security/findings/{id}`, `POST /security/findings/{id}/fix-prompt`
- Added: `POST /security/deps/check` — parses `package.json` / `requirements.txt`, flags invalid names and typosquats; registry metadata is labelled simulated in demo
- Added: `POST /security/rls-test` and `GET /security/isolation-check` — switches to `reporx_app` (when present) and proves another tenant sees 0 rows; falls back to the RLS catalog check and says so
- Added: `GET/PATCH /security/policy` for egress allowlist, scan policy and approval rules (owner-only writes)
- Added: migration `0005_security_policy` with the same forced RLS policy as every tenant table
- Added: `backend/tests/test_security.py` — secret + SAST block, redaction, rescan idempotency, RBAC/cross-tenant, policy validation, RLS check, clean-scan proof 100, keyless deps/policy
- Fixed: RLS test clears `app.user_id` as well, so the memberships self-read policy cannot mask a leak
- Verified: 68 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff clean

## 2026-12-05 — v0.11.0 (Milestone 5: evidence)

- Added: append-only audit chain (`app/services/audit.py`) — every `run_events` row gets a `sha256(prev_hash + canonical_json(...))` row in the same transaction; genesis prev hash is 64 zeros
- Added: `GET /runs/{id}/audit`, `POST /runs/{id}/audit/verify`, demo-only `POST /runs/{id}/audit/tamper` (rewrites one payload; `{restore: true}` heals the chain)
- Added: proof scoring from stored evidence with 100 points across brief, spec, schema, api, ui, build, test, security, rls, audit; missing evidence earns 0
- Added: proof block policy — any critical/high finding or gitleaks secret forces score 0 and a `block` check
- Added: signed `.reporx` zip bundle (`manifest.json`, `events.ndjson`, `graph.json`, `checks.json`, `findings.json`, `chain.json`, `artifacts/run.json`, `signature.txt`) with deterministic zip metadata
- Added: offline `POST /bundles/verify` with size, path traversal, symlink, hash, chain and signature checks
- Added: `POST /runs/{id}/fork` with `from_seq` and `skip_node` (fork from the actions endpoint still works)
- Fixed: audit hashes are computed on UTC timestamps and store `node_key`, so verification is independent of the DB session timezone
- Fixed: DB connections set `timezone=UTC` so API timestamps stay ISO-8601 UTC
- Added: migration `0004_audit_node_key`
- Added: `backend/tests/test_proof.py` — score 100, bundle round-trip, tamper/restore, block policy, RBAC, cross-tenant isolation, fork endpoint
- Verified: 65 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff clean

## 2026-12-05 — v0.10.0 (Milestone 4: run engine)

- Added: stable 12-node graph with per-run deterministic details (`app/services/graph.py`)
- Added: run executor with queued/running/blocked/passed/failed/cancelled transitions, `cursor` checkpoint and evidence per node
- Added: `POST /runs`, `GET /runs/{id}`, nodes, node detail, log, trace, actions, SSE events
- Added: approval gate via `constraints.approval_required`; run parks at `build` and approves/rejects through the actions endpoint
- Added: actions pause, resume, cancel, retry, approve, reject and fork (fork clones passed prefix and links `parent_run_id`)
- Added: in-memory queue with claim/ack/release and visibility timeout (`app/services/queue.py`)
- Added: `backend/tests/test_runs.py` — lifecycle, approval gate, pause/resume/cancel, fork, RBAC, cross-tenant, SSE replay, queue timeout
- Verified: 62 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff clean
- Known gap: `WORKER_INLINE=true` executes synchronously in the request, not in a separate worker thread; no real kill-restart test yet (T-043, T-048)

## 2026-12-05 — v0.9.0 (Milestone 3: projects, imports, spec)

- Added: `projects` CRUD — `GET/POST /projects`, `GET/PATCH/DELETE /projects/{id}`, tenant-scoped, editor for writes, owner for delete
- Added: ZIP + GitHub imports — host allowlist, size caps, zip-slip/bomb/symlink/encryption guards, ignored directories stripped
- Added: import-time secret scan + redaction and taint scan; tainted imports are stored as `quarantined` (migration `0003`)
- Added: import tree + file read endpoints with path containment and 200KB read cap
- Added: spec system — `/spec/clarify`, `/spec/generate`, `GET/PATCH /spec/{id}`, constitution CRUD, export to 5 formats, readiness checks
- Added: `backend/tests/test_projects.py`, `test_imports.py`, `test_spec.py`
- Verified: 53 tests pass with Postgres; keyless suite passes with DB tests skipped; ruff check + format clean
- Decided: imports stay on temp disk only; spec generation is deterministic and keyless first (D-026, D-027)

## 2026-12-05 — v0.8.0 (Milestone 2: auth and tenancy)

- Added: JWT verification for Supabase HS256 or zero-key demo HS256 tokens; expired/forged/claim-mismatched tokens rejected
- Added: principal resolution from `memberships`; per-request transaction-local RLS context (`app.tenant_id`, `app.user_id`)
- Added: RBAC matrix (owner/editor/viewer) and dependencies; 7-row policy matrix
- Added: `GET /tenants/current`, member list/add/patch/remove with owner-only writes and last-owner protection
- Added: `test_auth.py`, `test_tenancy.py`; RLS isolation runs as non-superuser when `DATABASE_APP_ROLE` is set
- Verified: 35 tests pass with Postgres; keyless suite stays green
- Decided: tenant/role come from `memberships`, never JWT claims (D-025)

## 2026-12-04 — v0.3.0 (documents phase)

- Added: `brain/` folder 00–20 as the project constitution
- Added: Phase 0 pre-build document set in `docs/MASTER_PROMPT.md`
- Added: demo script, threat model, env matrix, prompt pack
- Changed: build location to `C:\Users\bhagy\Desktop\New folder\RepoRx`
- Changed: scope frozen at v1.1 feature list, 12-node graph
- Removed: week-by-week timeline from master doc (spec-only now)
- Decided: no multi-account provider rotation (ToS)

## 2026-12-04 — v0.7.0 (data layer + RLS)

- Added: 22 SQLAlchemy models across tenancy, work, runs, security, providers, evidence
- Added: async Alembic env + `0001_initial_schema` (generated against real Postgres 16)
- Added: `0002_rls` — RLS on 22 tables, `app.current_tenant_id()` / `app.current_user_id()`, `reporx_app` test role
- Added: 10 schema invariants + 2 real two-tenant isolation tests
- Added: `run_dev.py` for Windows SelectorEventLoop with psycopg async
- Verified: 22 tests pass; upgrade → downgrade → upgrade reversible; `alembic check` no drift; ruff clean
- Changed: docs RLS pattern from `auth.jwt()` to transaction-local `app.tenant_id` (portable to non-Supabase Postgres)
- Noted: 22 tables total, 20 carry `tenant_id` (matches the "20-table" contract)

## 2026-12-04 — v0.6.0 (backend foundation)

- Added: `backend/app/` package layout — core config, JSON logging, redaction, typed errors, request-id middleware
- Added: async SQLAlchemy engine + `check_database` that degrades to `not_configured` with no DB
- Added: `/api/health`, `/api/meta/config`, and the 12-node demo endpoints under the new app factory
- Added: 12 pytest tests (health, request id, meta config, demo graph, audit chain, redaction)
- Added: `backend/pyproject.toml` with ruff + pytest config
- Verified: `pytest` 12 passed, `ruff check` clean, `ruff format --check` clean, uvicorn serves health + 12-node graph
- Changed: `backend/main.py` is now a thin shim over `app.main:app`

## 2026-12-04 — v0.5.0 (UI skills)

- Added: `brain/23_UI_SKILLS_PLAYBOOK.md` from ui-skills.com
- Added: `docs/QUESTIONS.md` — 24 blocking questions with defaults
- Added: Phase 0 section to `docs/MASTER_PROMPT.md`, version 1.2
- Changed: landing and workspace prompts now carry the design-engineering rules

## 2026-12-04 — v0.4.0 (skills + edge)

- Added: `brain/21_AGENT_SKILLS_PLAYBOOK.md` from addyosmani/agent-skills (26 skills, 5 personas)
- Added: `brain/22_EDGE_SECURITY_CLOUDFLARE.md` — WAF, Turnstile, AI Gateway, R2, Access, portability
- Added: `CONSTRAINTS.md` at repo root — floor, enforced numbers, commands, exceptions
- Added: Milestone 9 microtasks for edge security and quality gates
- Changed: Cloudflare is an edge layer, not an 11th API slot
- Changed: security review uses the `security-auditor` persona severity table

## 2026-12-03 — v0.2.0

- Added: FastAPI skeleton (`/api/health`, `/api/analyze`, `/api/audit/demo`, `/api/apis`)
- Added: Next.js VS Code-style shell demo with React Flow DAG
- Added: mock spec generation and audit chain tamper demo
- Changed: replaced light UI and n8n-style components with dark shell

## 2026-12-02 — v0.1.0

- Added: RepoRx concept, scope document, report outline
- Decided: unit of work is a run, not a chat
- Decided: proof + audit + security gate are the differentiators
