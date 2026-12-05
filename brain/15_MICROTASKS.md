# 15 â€” Microtasks

Status: ðŸŸ¢ LIVE. Every piece of work exists here first. One task = one sitting (15 min â€“ 2 h).

## How to use

- Status: `TODO`, `IN_PROGRESS`, `BLOCKED`, `DONE`.
- A task is `DONE` only when it meets `00_MASTER_RULES.md` Â§4.
- Finished tasks older than the current milestone move to Archive at the bottom.
- Never start a task that is not in this file.

## Task template

```
### [T-000] Title
- Status: TODO
- Related spec: 0X_FILE.md Â§N
- Description:
- Acceptance:
  - [ ] ...
- Files likely touched:
- Notes:
```

## Milestone 0 â€” Pre-build documents (DONE)

- [x] T-001 brain/ folder written (00â€“20)
- [x] T-002 MASTER_PROMPT v1.2 with Phase 0
- [x] T-003 Report outline
- [x] T-004 Demo script
- [x] T-005 Threat model (10_SECURITY Â§1)
- [x] T-006 API contract index
- [x] T-007 Env matrix
- [x] T-008 Prompt pack (constitution + agent rules)

## Milestone 1 â€” Backend foundation

- [x] T-010 Repo skeleton `backend/app/{core,api,models,schemas,services,db}`
- [x] T-011 Settings via pydantic-settings, `.env.example` complete
- [x] T-012 Postgres connection, session factory, health check
- [x] T-013 SQLAlchemy models for all 22 tables
- [x] T-014 Alembic init + first migration (reversible, `alembic check` clean)
- [x] T-015 RLS policies migration + two-tenant isolation test (`reporx_app` role, `SET ROLE`)
- [x] T-016 Structured logging + request id middleware
- [x] T-017 Redaction middleware (secrets never logged)
- [x] T-018 Error envelope + exception handlers
- [~] T-019 Demo-mode flag: every service has a keyless path (auth/tenancy + demo endpoints done; remaining services later)

## Milestone 2 â€” Auth and tenancy

- [x] T-020 JWT verify (Supabase HS256 secret / demo HS256 zero-key), tenant claim validated; tenant/role resolved from memberships (D-025)
- [x] T-021 Tenant + membership bootstrap on first login (idempotent)
- [x] T-022 RBAC dependency + 7-row matrix (`app/core/rbac.py`) enforced on member management
- [x] T-023 `GET /tenants/current`, members list/add/patch/remove (`/api/tenants/current/members`)
- [x] T-024 Tests: 401/403/404/409 matrix, expired/forged token, cross-tenant claim + RLS read isolation

## Milestone 3 â€” Projects, imports, spec

- [x] T-030 Projects CRUD with tenant scoping
- [x] T-031 GitHub import (host allowlist, size caps)
- [x] T-032 ZIP import with zip-slip / bomb / symlink guards
- [x] T-033 Taint scan + quarantine
- [x] T-034 Import-time secret scan + redaction
- [x] T-035 Clarify questions endpoint
- [x] T-036 Spec triad generation with schema validation + template fallback
- [x] T-037 Constitution CRUD
- [x] T-038 Spec export (cursorrules/AGENTS/SKILL/CLAUDE)
- [x] T-039 Spec readiness checks

## Milestone 4 â€” Run engine

- [x] T-040 Run + run_node + run_event models and repos (models existed; tenant-scoped repos added)
- [x] T-041 12-node graph definition and transitions (`app/services/graph.py`)
- [x] T-042 Queue (Redis or in-memory) with claim/visibility timeout (`app/services/queue.py`)
- [~] T-043 Inline execution (`WORKER_INLINE=true`) runs synchronously in the request; no separate thread yet
- [x] T-044 Node executor with checkpoint cursor (`run.cursor`, resumable from queued/blocked nodes)
- [x] T-045 SSE stream with `after_seq`, heartbeat, no duplicates (`/runs/{id}/events`)
- [x] T-046 Actions: pause, resume, cancel, retry, approve, reject, fork
- [x] T-047 Approval gate for risky nodes (`constraints.approval_required`, parks at build)
- [~] T-048 Pause/resume/cancel + SSE replay tests pass; no real kill-restart test yet

## Milestone 5 â€” Evidence

- [x] T-050 Audit append with hash chain (`app/services/audit.py`, appended in the same transaction)
- [x] T-051 Audit verify + tamper + restore (`/runs/{id}/audit`, `/verify`, demo-only `/tamper`)
- [x] T-052 Proof scoring with weights and caps (`app/services/proof.py`, 100-point weights)
- [x] T-053 Proof block policy (critical/high/secret -> score 0 + `block` check)
- [x] T-054 `.reporx` bundle export (signed, deterministic zip, `GET /runs/{id}/bundle`)
- [x] T-055 Bundle verify (offline, byte-exact, size/path/symlink guards)
- [x] T-056 Fork run from audit point (`POST /runs/{id}/fork` with `from_seq` + `skip_node`)

## Milestone 6 â€” Security gate

- [~] T-060 Semgrep runner with 90s cap + `unavailable` handling (built-in deterministic rules; no external semgrep binary)
- [x] T-061 Gitleaks runner + redaction (import secret findings become `gitleaks` critical rows; snippets stay redacted)
- [x] T-062 Dependency existence + typosquat check (`POST /security/deps/check`, keyless registry stub labelled simulated)
- [x] T-063 RLS two-account isolation test runner (`POST /security/rls-test`, `reporx_app` role with catalog fallback)
- [x] T-064 Finding â†’ file:line + node mapping (`app/services/security.py`, path-to-node map)
- [x] T-065 Fix prompt generation (`POST /security/findings/{id}/fix-prompt`)
- [x] T-066 Policy config CRUD (`GET/PATCH /security/policy`, migration `0005_security_policy`)

## Milestone 7 â€” Providers

- [x] T-070 Provider registry, AES-GCM key storage, `key_last4` (`app/core/crypto.py`, `app/services/providers.py`)
- [x] T-071 LLM router fast/strong tier (`choose_tier` + `resolve_chain`)
- [x] T-072 Fallback chain + circuit breaker (5 failures / 2 min -> open 5 min; template always last)
- [x] T-073 Usage ledger + cost meter (`GET /providers/usage`, `llm_usage`, `estimate_cost`)
- [x] T-074 API mesh 10 slots with test/kill/restore (4 LLM providers + 6 service slots; `GET /apis`)
- [x] T-075 Tests: fallback, breaker, no key leak (`tests/test_providers.py`; ciphertext at rest checked)

## Milestone 8 â€” Deploy and demo

- [x] T-080 Dockerfile + compose (Postgres, Redis, API; non-root user, healthcheck, migrations on boot)
- [~] T-081 CI workflow written (`.github/workflows/ci.yml`: ruff, pytest + Postgres, Next typecheck/build, Trivy, gitleaks); not yet run on GitHub
- [x] T-082 CD workflow + smoke test (`.github/workflows/cd.yml`; optional Render/Vercel hooks and `/api/health` polling)
- [x] T-083 Seed script (3 demo projects, idempotent: `python -m scripts.seed`)
- [ ] T-084 Render + Vercel + Supabase + Upstash deploy (needs keys)
- [x] T-085 Warm-up cron (`.github/workflows/warmup.yml`, every 10 minutes + manual dispatch)
- [~] T-086 Demo dry run x3 (one keyless run green via `scripts/demo_check`; repeat x3 against the deployed URL)
- [ ] T-087 Backup recording
- [x] T-088 Rate limits: 60 req/min per identity, 10 runs/hour, 5 imports/hour (`app/core/ratelimit.py`, 429 + `Retry-After`)
- [x] T-089 Payload caps: 1MB JSON / 25MB multipart (`BodySizeLimitMiddleware`, 413 before the handler)
- [x] T-08A Nightly workflow: pip-audit, npm audit, keyless suite (`.github/workflows/nightly.yml`)

## Milestone 9 â€” Edge security and quality bar

- [ ] T-090 `CONSTRAINTS.md` trial run: each enforced command fails on a violation, passes a control
- [~] T-091 Cloudflare zone setup: DNS proxy, SSL, Bot Fight, 3 WAF rules, cache rules (API-side origin lock done; dashboard rules still need a zone)
- [x] T-092 Turnstile server verify on imports (`require_turnstile`; demo bypass is labelled, production without a secret fails closed)
- [~] T-093 AI Gateway URL helper + status (`gateway_provider_url`); router still calls providers directly until `CLOUDFLARE_AI_GATEWAY_URL` is set
- [~] T-094 Storage backend detection (`bundle_storage_backend` -> `inline`/`supabase`/`r2`); R2 presigned upload not implemented yet
- [x] T-095 `/admin/tenants` behind admin-email check + owner fallback in demo; edge Access is defense in depth, never trusted
- [x] T-096 Edge config endpoint (`GET /meta/edge`) + `edge` block in `/meta/config`, honest `configured` vs `verified`
- [x] T-097 SSE headers: `no-cache, no-transform`, `X-Accel-Buffering: no`, `nosniff`
- [ ] T-098 Capture edge evidence for the report (blocked request, Turnstile, gateway dashboard, R2 hash)
- [ ] T-099 Security-auditor pass on auth, import, audit chain, bundle, provider keys

## Milestone 10 — Usable product: frontend, demo auth, one-URL deploy

- [x] T-100 `POST /auth/demo-token` + `GET /auth/me`; stable per-browser identity, DB-aware membership, 12h TTL, disabled outside demo mode (`app/api/routes/auth.py`, `app/schemas/auth.py`, `tests/test_deploy.py`)
- [x] T-101 `GET /runs?project_id=&limit=` newest-first history (`app/services/runs.py`, `app/api/routes/runs.py`)
- [x] T-102 LLM router: Ollama → Gemini → Groq → OpenRouter → template; live-only enrichment; `/meta/config#llm` (`app/services/llm.py`)
- [x] T-103 Static UI serving from FastAPI; explicit `FRONTEND_DIR` authoritative; API-only JSON root kept (`app/main.py`, `tests/test_deploy.py`)
- [x] T-104 Frontend rewrite: typed API client + workspace provider (`lib/api.ts`, `lib/types.ts`, `lib/workspace.tsx`)
- [x] T-105 Console views: Build, Projects (history/imports), Integrations (Ollama/keys/mesh), Security (policy/findings/edge), Audit (chain/proof/bundle) (`components/`)
- [x] T-106 Design system: dark mission control, hairline panels, one amber accent, dense mono evidence, responsive rail (`app/globals.css`)
- [x] T-107 Static export config; remove React Flow/mocks; `npm run typecheck` (`next.config.mjs`, `package.json`)
- [x] T-108 Root all-in-one image + compose app service + optional Ollama profile (`Dockerfile`, `.dockerignore`, `docker-compose.yml`)
- [x] T-109 Render Blueprint + single-image GHCR CD with UI/health smoke (`render.yaml`, `.github/workflows/cd.yml`)
- [x] T-110 README deploy/self-host/Ollama section and contract/decision updates
- [x] T-111 Verify: ruff, keyless suite, DB suite, `tsc --noEmit`, `npm run build`
- [~] T-112 Browser end-to-end pass against the local all-in-one app (demo sign-in, run, audit, bundle); API-level E2E passed, no browser connected
- [x] T-113 Root image built and run end to end in CI (Postgres + migrations, UI at `/`, demo auth, project, run, audit, history) — local Docker still unavailable
- [x] T-116 Honest LLM status: `ollama_configured` needs an explicit `OLLAMA_BASE_URL`; provider list and UI badge no longer claim a live model from the localhost default
- [ ] T-114 Deploy via Render Blueprint and run `scripts/demo_check` against the public URL
- [~] T-115 Verify with real keys when available: local Ollama probe + live `/api/analyze` done (`qwen2.5:0.5b`, `configured`/`Reachable`); still open: Supabase/JWKS, cloud LLM, Turnstile, R2, edge evidence, Ollama inside Docker/Render

## Archive

(none yet)

