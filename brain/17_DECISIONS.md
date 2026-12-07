# 17 — Decisions (ADR log)

Status: 🟢 ACTIVE. Any decision that changes architecture, scope, or a rule goes here before code.

## Format

```
## D-00N — Title
- Date:
- Status: accepted | superseded by D-00X | rejected
- Context:
- Decision:
- Consequences:
```

## Accepted

### D-011 — Full product, not a demo shell
- Date: 2026-12-04
- Context: owner wants a complete working major project, deployed, reviewable end to end.
- Decision: build every P0 flow for real, with demo fixtures only as fallback. No screen that only animates.
- Consequences: longer build; each phase must end in something that actually works.

### D-012 — Solo build, private repo, reviewer sees everything
- Date: 2026-12-04
- Decision: one builder; private GitHub repo shared with the reviewer; live app + code + report all reviewable.
- Consequences: no hand-off assumptions; docs must carry context between sessions (`brain/`).

### D-013 — Free stack locked: Vercel + Render + Supabase + Upstash
- Date: 2026-12-04
- Decision: keep the free combination already specced. Warm-up cron for Render cold start. ₹0 budget.
- Consequences: 512MB backend, 500MB DB, inline worker. Design within limits.

### D-014 — Cloudflare as optional edge layer
- Date: 2026-12-04
- Decision: Turnstile + AI Gateway first; WAF, R2, Access only if time. Every piece optional at runtime.
- Consequences: no hard dependency; `/api/meta/config` reports what is actually on.

### D-015 — Supabase Auth, two seeded tenants
- Date: 2026-12-04
- Decision: Supabase Auth, JWT with `tenant_id` and `role`; two seeded accounts plus CI isolation test.
- Consequences: RLS policies depend on the JWT claim shape; auth tests come before feature tests.

### D-016 — Both online and offline paths verified
- Date: 2026-12-04
- Decision: live online is primary; zero-key template mode and local Ollama (if installed) are the offline paths.
- Consequences: every service needs a keyless branch, and the demo script tests both.

### D-017 — Static trace view, not a live collector
- Date: 2026-12-04
- Decision: store spans in `traces`, render a replay. No OTel collector on free tier.
- Consequences: UI can still show latency and spans; no extra infra.

### D-018 — Report is 60+ pages, evidence-backed
- Date: 2026-12-04
- Decision: 60-page minimum, iterative + spec-driven framing, every feature mapped to a test or screenshot.
- Consequences: capture evidence during build, not at the end.

### D-022 — RLS reads a session setting, not `auth.jwt()`
- Date: 2026-12-04
- Context: the spec's policy used `auth.jwt()`, which only exists on Supabase. Local dev and CI run plain Postgres.
- Decision: policies call `app.current_tenant_id()` / `app.current_user_id()`, backed by `set_config(..., true)` set per request. Same predicate everywhere.
- Test: the isolation test runs as a non-superuser `reporx_app` via `SET ROLE`, so a superuser cannot make it pass by bypassing RLS.
- Consequences: the API sets both settings inside the request transaction; `get_session` owns that transaction.

### D-023 — 22 tables, 20 tenant-scoped
- Date: 2026-12-04
- Decision: the data model has 22 tables. `tenants` and `profiles` have no `tenant_id`; the other 20 do and get the standard policy.
- Consequences: the report says "22 tables, 20 tenant-scoped" instead of "20 tables".

### D-024 — Do not rebuild the frontend in this repo
- Date: 2026-12-04
- Decision: the owner builds UI in Antigravity from MASTER_PROMPT Parts A/A2 + `brain/08` + `brain/23`. Backend is built here.
- Consequences: no new UI work from the backend session; only the API contract is shared.

### D-025 — Tenant and role resolved from `memberships`, not JWT claims
- Date: 2026-12-04
- Context: Supabase custom claims need an Auth Hook that may not be configured; trusting a client-supplied `tenant_id` would defeat isolation.
- Decision: the JWT identifies the user (`sub`, `email`). Tenant and app role come from `memberships`. If the JWT carries `tenant_id`, it must match a membership or the request is rejected.
- Consequences: no Supabase hook required; one extra membership query per request; a user can belong to several tenants and switch by re-issuing a token or passing the tenant choice server-side.
- Supersedes: the JWT-claim part of D-015. Supabase Auth stays.

### D-026 — Zero-key demo tokens + per-request RLS context
- Date: 2026-12-05
- Context: the demo must run with no Supabase project or keys, but the same auth and isolation code must run when keys exist.
- Decision: when `SUPABASE_JWT_SECRET` is empty and `DEMO_MODE=true`, accept HS256 tokens minted locally by `mint_demo_token`; when a secret is configured, verify Supabase tokens with it. Both paths call the same principal resolver. Every request sets transaction-local `app.tenant_id` / `app.user_id` before any query.
- Consequences: demo tokens are clearly demo-only and are never accepted in production (`demo_mode=false`); optional `DATABASE_APP_ROLE` runs local checks as a non-superuser so RLS is real, not bypassed.
- Test: forged/expired/wrong-claim tokens are rejected; two-tenant reads stay isolated with and without the app role.

### D-027 — Imports live on temp disk; spec generation is deterministic first
- Date: 2026-12-05
- Context: uploaded source trees can be large and hostile, and provider keys are not available yet.
- Decision: imports are extracted only under `<temp>/reporx-imports/<tenant>/<import>` or `IMPORT_ROOT`; the database stores metadata, counts and findings, never the archive. Taint findings set status `quarantined`. Spec generation uses a deterministic, keyless builder; a provider-backed generator can replace `build_spec` later without changing the API. `POST /spec/generate` may auto-create the project when `project_id` is omitted.
- Consequences: temp storage must be cleaned on failure and never served as a file tree without path containment checks; quarantine is an allowed import status (migration 0003); generated specs are real editable content, labelled `simulated` only when no DB exists.
- Rejected: storing archives in Postgres; executing imported instructions; blocking the whole spec flow on provider keys.

### D-028 — Events are the run log, and the inline executor is synchronous first
- Date: 2026-12-05
- Context: SSE needs replay without duplicates, and the free-tier demo runs one worker.
- Decision: every transition writes a `run_events` row with a per-run monotonic `seq`; `GET /runs/{id}/events?after_seq=N` replays from the log and closes on a terminal status. `WORKER_INLINE=true` executes the graph synchronously in the request until a gate or completion; the queue contract (claim/ack/visibility timeout) is in place for a later background loop.
- Consequences: a POST may return a run that is already `passed`; the UI must read status rather than assume it is queued. A real kill-restart/threaded worker remains future work (T-043, T-048).
- Rejected: websocket-only updates; sequence numbers derived from timestamps (duplicates on retry).

### D-029 — Evidence is computed from stored rows, and bundles are HMAC-signed in demo
- Date: 2026-12-05
- Context: the proof score and `.reporx` bundle must be verifiable without provider keys, but every score has to map to a real check (MASTER §8.5).
- Decision: the audit chain stores `node_key` and hashes timestamps normalized to UTC. `compute_proof` scores only stored node status/output, audit state and `security_findings`; critical/high findings or gitleaks secrets force score 0. Bundles are deterministic zips signed with `hmac-sha256` using `BUNDLE_SIGNING_KEY`, falling back to a fixed demo key labelled `hmac-sha256-demo`. `POST /bundles/verify` is offline and checks size, paths, symlinks, file hashes, chain and signature.
- Consequences: changing `BUNDLE_SIGNING_KEY` invalidates older demo bundles; that is intended. Real asymmetric signing can replace `sign_bundle` later without changing the endpoint. The proof GET computes a report when none exists so the UI does not dead-end.
- Rejected: scoring from node counts alone; trusting the zip's manifest without recomputing file hashes; storing bundles in Postgres.

### D-030 — Security scans are deterministic and built-in; policy writes are the owner approval
- Date: 2026-12-05
- Context: Semgrep/Gitleaks binaries and registry APIs are not available in the zero-key demo, but findings still have to be real and blocking.
- Decision: `scan_run` reads the latest imported tree, reuses the import-time secret findings as `gitleaks` critical rows, and applies a fixed SAST rule table to `.py/.js/.jsx/.ts/.tsx`. Any critical/high or secret sets the scan `blocked`, marks the run `failed`, and proof then scores 0. `POST /security/deps/check` validates names and typosquats locally and labels verdicts `simulated`; no package is installed. `/security/rls-test` uses `SET LOCAL ROLE reporx_app` when the role exists, otherwise verifies `relrowsecurity + relforcerowsecurity + policy` in the catalog and labels the result simulated. `GET/PATCH /security/policy` stores one row per tenant (`0005_security_policy`); an owner PATCH is the explicit policy-change approval in the demo.
- Consequences: rescanning replaces findings for the run, so counts never double. When real scanners are installed they can replace `_sast_drafts` behind the same endpoint without changing response shapes. Policy changes are not run-scoped, so they are not in the run audit chain.
- Rejected: silently passing when a scanner is unavailable; querying npm/PyPI on every demo request; storing policy in process memory (lost on restart, different per worker).

### D-031 — Provider keys require a real secret; provider/mesh state is tenant-scoped
- Date: 2026-12-05
- Context: Milestone 7 adds BYOK keys, an API mesh and a usage ledger. The demo has no provider keys and must still render provider/mesh views honestly.
- Decision: Store keys as AES-GCM ciphertext with a key derived from `PROVIDER_KEY_SECRET`; if it is unset, `POST /providers/{name}/key` returns 503 instead of using a code constant. Only `key_last4` is returned. `GET /providers` works keyless and reports `mock`/`unconfigured` statuses; live probes run only when `DEMO_MODE=false`. The circuit breaker is in-process (5 failures in 2 minutes opens for 5 minutes) with a template fallback at the end of every chain. `/apis` is the authenticated non-model mesh (6 slots); 4 LLM providers + 6 services = the 10 API slots in `brain/05_DATA_SOURCES.md`. Kill/restore state lives in `api_slots`; every mesh test appends `api_calls`.
- Consequences: Restarting the API clears breaker state; that is acceptable for the demo and avoids another table. Provider usage is a real ledger (`llm_usage`), so `/providers/usage` stays truthful even when the demo makes no calls. When keys arrive, set `PROVIDER_KEY_SECRET` before storing any key; encrypted rows cannot be recovered without it.
- Rejected: a hard-coded demo encryption key (would encrypt real user keys insecurely); storing keys in process memory; returning `key_last4` during key creation only (the list view needs it); probing providers on every list request (free-tier cost and latency).

### D-032 — Limits are in-process and per-identity, not per-IP or per-account
- Date: 2026-12-05
- Context: The contract fixes 60 req/min per tenant, 10 runs/hour and 5 imports/hour (brain/07_API_CONTRACT.md §5). Free-tier hosting has no Redis guarantee, and the demo must not depend on Upstash.
- Decision: `RateLimitMiddleware` keys the global bucket by authenticated subject (tenant or user) and falls back to client IP only for anonymous traffic. `rate_limit()` dependencies key the run/import quotas by `tenant_id`. Both read limits from Settings at request time so tests and deploys can override them. `/api/health` is exempt so the warm-up cron never consumes budget. State is an in-process sliding window; there is no shared store.
- Consequences: Multiple workers would each hold their own window, so effective limits multiply until a shared store is added. Restart clears usage. 429s carry `Retry-After` and the `RATE_LIMITED` error code so the UI can show a real message.
- Rejected: per-IP limits only (NAT would punish a whole campus); per-account rotation (D-004); a Redis hard dependency for the demo.

### D-033 — Edge features are optional, reported honestly, and gated in the API
- Date: 2026-12-05
- Context: Cloudflare is defense in depth (D-014), but the API must not depend on it and must not claim it is on. Turnstile/Access can be absent in the zero-key demo.
- Decision: `app/services/edge.py` is the single source: Turnstile verifies live when `TURNSTILE_SECRET` is set, passes as a labelled `demo-bypass` in demo mode, and fails closed in production without a secret. `GET /meta/edge` and `/meta/config#edge` separate what is `configured` from what must be `verified` in the dashboard. `/admin/tenants` checks `ADMIN_EMAILS` server-side and never trusts an edge header; demo falls back to the tenant owner so the screen is reachable without keys. AI Gateway and R2 are URL/backend helpers only until their env vars exist; the bundle path stays the signed inline response.
- Consequences: When keys arrive, wiring the gateway/R2 changes call sites, not contracts. The UI badge can show `demo-bypass`/`off` without pretending production is protected.
- Rejected: trusting `CF-Access-Authenticated-User-Email` without a server-side check; silently disabling Turnstile when the secret is missing; claiming WAF/cache rules from process env.

### D-038 — The built image is verified at runtime in CI, not just built
- Date: 2026-12-05
- Context: Docker is unavailable on the build machine, so a Dockerfile that builds proves little. The first CI container run found a missing `greenlet`, which would have crashed migrations and the API on every Linux host.
- Decision: `.github/workflows/cd.yml` builds the all-in-one image, then a `container` job starts that exact image against a Postgres 16 service and exercises health, the served UI, demo sign-in, tenant bootstrap, project creation, a full run, the audit chain, run history and `meta/config`. The deploy job depends on that smoke, not only on the build.
- Consequences: a broken image blocks the pipeline before Render. The smoke uses the real entrypoint, so migrations are covered. It runs on `--network host`, which is Linux-only; local Docker and Render runtime remain separately unverified until a machine or account is available.
- Rejected: trusting a green build; running only `docker build` with no container start.

### D-039 — "Ollama configured" means an operator set the endpoint
- Date: 2026-12-05
- Context: `OLLAMA_BASE_URL` needs a default so `run_dev.py` can reach a local model, but the same default made `/meta/config` and the provider list report a model that might not exist. The UI then showed "ollama llama3.2:3b" on a host with no Ollama.
- Decision: `Settings.ollama_configured` is true only when `ollama_base_url` is explicitly present in the environment or `.env`. The router still attempts the localhost default, but status surfaces report `unconfigured` until an operator sets it. With an explicit endpoint the provider reports `configured` (set, not yet probed) and is not labelled simulated; the demo-mode Test button performs a real probe. The integrations header shows a live badge only when a provider's status is actually `live`.
- Consequences: a local model works out of the box while the UI stays honest. Compose leaves the variable empty unless the operator sets it (host or `ollama` profile), and Render leaves it to the dashboard. A provider test remains the way to verify reachability and the model list.
- Rejected: claiming a reachable model from a default URL; probing Ollama on every `/meta/config` request.

### D-034 — One all-in-one image and URL for self-host and public deploy
- Date: 2026-12-05
- Context: The product has to be usable by anyone on their own machine and reachable at a public URL without asking them to run two servers or buy hosting. Render's free web service and a laptop both favor one process.
- Decision: the root `Dockerfile` builds the Next.js static export in a Node stage, copies it to the FastAPI image as `/app/static`, and FastAPI mounts it last at `/` so `/api/*` always wins. `docker compose up --build` is the self-host path; `render.yaml` is the public Blueprint. The API-only mode stays: with no UI build the JSON root returns. A CD workflow builds `ghcr.io/<owner>/<repo>:latest` from the root image.
- Consequences: one URL, no CORS in the hosted default, one healthcheck. The UI must stay a static export (no server components, no Next API routes); `NEXT_PUBLIC_API_URL` is empty in the export so requests are same-origin. Docker is not available on the build machine, so the image is written and reviewed but not built here.
- Rejected: separate Vercel frontend + Render API for v1 (two deploys, CORS, two env sets); serving the UI from a CDN only.

### D-035 — Demo sign-in is a local HS256 token, memory-only in the browser
- Date: 2026-12-05
- Context: Supabase keys are absent, but the console still needs an authenticated identity to exercise tenancy, runs and audit. A hard-coded token in the bundle or localStorage would leak and rot.
- Decision: `POST /api/auth/demo-token` takes a stable per-browser `client_id`, derives a uuid5 user, resolves a real membership when the database is present (bootstrapping a personal workspace otherwise), and mints the existing local HS256 token with a 12h TTL. The frontend holds the token in memory only and re-mints on reload. The route returns 403 when `DEMO_MODE` is false. Tenant/role still come from `memberships`, never from claims (D-025).
- Consequences: reloading the page re-authenticates; a known `client_id` gives the same demo workspace. Without a configured `PROVIDER_KEY_SECRET`, the demo signing secret is stable and public, which is acceptable only because demo mode is open by design. Real tenants require `DEMO_MODE=false` + Supabase.
- Rejected: a static token committed to the frontend; trusting a `tenant_id` claim from the demo token.

### D-036 — Frontend is a static export with an in-memory API client
- Date: 2026-12-05
- Context: The old UI was a mock graph with mock data and no backend calls. The contract already covers every screen.
- Decision: rewrite the repo-root Next app as a dark mission-control console (Build, Projects, Integrations, Security, Audit) driven by `lib/workspace.tsx`. `lib/api.ts` is a typed client for the documented endpoints only; `lib/types.ts` mirrors the Pydantic schemas. Run history comes from `GET /api/runs?project_id=&limit=` newest first. The export uses `trailingSlash` and unoptimized images; stale React Flow components and mocks are removed.
- Consequences: any new endpoint must land in `docs/MASTER_PROMPT.md` §5, `brain/07_API_CONTRACT.md` and `lib/types.ts` together. The UI cannot claim edge protection that `/meta/edge` reports as unverified.
- Rejected: keeping React Flow for the pipeline (decorative, heavy); a second frontend directory.

### D-037 — Ollama is the default real LLM; cloud keys are fallbacks
- Date: 2026-12-05
- Context: The owner explicitly wants `ollama` on a local machine, while the public demo may have no model at all.
- Decision: `app/services/llm.py` resolves `LLM_MODE=auto` in order Ollama → Gemini → Groq → OpenRouter → deterministic template. A live call is attempted with a timeout; only a successful live response is labelled live, otherwise the run keeps `mode: "demo"` and the template output. `GET /api/meta/config#llm` reports `mode`, `live`, `ollama_configured` and `ollama_model` without exposing keys. Compose exposes `OLLAMA_BASE_URL`, and an optional `ollama` profile runs a local model container.
- Consequences: self-host works with no cloud account. The public demo stays deterministic unless keys or a reachable Ollama exist. No free-tier key rotation (D-004).
- Rejected: making a cloud provider mandatory; silently pretending template output came from a model.


### D-001 — Unit of work is a run, not a chat
- Date: 2026-12-02
- Context: chat UIs hide which step ran and why.
- Decision: every build is a `run` with ordered nodes, events, evidence.
- Consequences: needs a run engine, SSE, checkpoints. Worth it: proof and replay depend on it.

### D-002 — Proof is evidence-backed, never decorative
- Date: 2026-12-02
- Decision: proof score is computed only from stored evidence; a missing scanner caps at `warn`, never a silent pass.
- Consequences: no fake green ticks. Some demo paths show amber. That is correct.

### D-003 — Security gate can block proof
- Date: 2026-12-02
- Decision: any critical/high finding or any secret blocks proof issuance.
- Consequences: demo scenario 3 intentionally fails. Must be narrated as a feature.

### D-004 — No multi-account rotation of free tiers
- Date: 2026-12-03
- Context: idea to rotate 10 free accounts of one provider.
- Decision: rejected. ToS violation. One key per provider per tenant.
- Consequences: rely on fallback chain + template mode instead.

### D-005 — In-process worker on free tier
- Date: 2026-12-03
- Context: Render free has no separate worker.
- Decision: `WORKER_INLINE=true` runs a single worker thread in the API process. Separate process locally.
- Consequences: one concurrent run on hosted demo. Acceptable; documented.

### D-006 — Frontend built in Antigravity from the spec
- Date: 2026-12-03
- Decision: assistant writes spec + backend; user builds UI in Antigravity from `docs/MASTER_PROMPT.md` Parts A/A2.
- Consequences: contract must be stable first. Frontend never invents endpoints.

### D-007 — Single workspace shell, not 9 pages
- Date: 2026-12-03
- Decision: one `/workspace/[projectId]` route with `?view=&tab=&node=` deep links.
- Consequences: simpler state, IDE feel, deep-linkable evidence.

### D-008 — Free stack: Vercel + Render + Supabase + Upstash
- Date: 2026-12-03
- Decision: no paid tier required. Cold start mitigated by cron warm-up.
- Consequences: 512MB RAM cap, 120s sandbox, 500MB DB. Design within these.

### D-009 — Demo mode is a first-class path
- Date: 2026-12-03
- Decision: with zero keys the full run works with template output, labelled `simulated`.
- Consequences: every service needs a keyless branch + test.

### D-010 — 12-node graph
- Date: 2026-12-04
- Decision: `trigger → clarify → analyze → spec → schema → api → ui → build → security_gate → test → proof → preview`, with conditional `approval`, `deps_gate`, `rls_gate`.
- Consequences: node keys are stable identifiers used by findings, audit, and tabs.

## Rejected (kept for the record)

| Idea | Why rejected |
|------|--------------|
| Existing-repo architecture map | overlaps `vorza` |
| Blast radius / churn / duplicate radar | overlaps `vorza`, scope creep |
| GitHub PR auto-fix bot | out of scope, needs write access |
| E2B / cloud sandbox | cost, free tier |
| 10 rotated free accounts | ToS violation |
| VS Code extension + MCP server (v1) | time, not core |
| Drag-drop feature architecting on canvas | v2 idea, not demo-critical |
| Autonomous coding agent | different product |

## Open questions

See `docs/MASTER_PROMPT.md` §Phase 0.9 and the 20-question list. Anything unanswered is `[NEEDS INPUT]` and blocks the dependent task.

### D-040 ? Never present simulated/missing scans as real security proof
- Date: 2026-12-07
- Context: the run engine marked the security gate passed with "available" scanners and proof could reach 100 without an actual scan.
- Decision: security/proof only count when scan evidence exists. Unconfigured external scanners are reported as `not_run`/unsupported; local rule scans are labeled simulated/demo where appropriate. No fake "Passed".
- Consequences: demo scores may be lower until a real scan is run; UI must label evidence provenance/simulated state.
