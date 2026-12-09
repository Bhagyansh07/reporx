# 10_API_CONTRACT — RepoRx (OpenCode-owned, factual)

LAST UPDATED IST: 2026-12-09 (bootstrap by OpenCode)
STATUS: DRAFT-FACTUAL (from current `phase0-stabilization` code; update when behavior changes)

## Base / runtime
- API base prefix: `/api` (default `api_prefix=/api`).
- Docs: `/api/docs`, OpenAPI: `/api/openapi.json`.
- Health: `GET /api/health` (no auth) -> `{status, service, version, env, demo_mode, database, time}`. `status` is `degraded` when DB check is `error`.
- Root: serves static UI (`frontend_dir` / `out` / `static`) when built UI present; else JSON `{name,version,docs,health,ui:false}`.
- Auth: `Authorization: Bearer <JWT>` for protected endpoints (except health/root/demo-token bootstrap when enabled).
- CORS: configured by `CORS_ORIGINS` (comma list). Credentials allowed. Allowed headers include `Authorization, Content-Type, X-Request-ID, X-Origin-Secret, X-Turnstile-Token`.
- Errors: API uses `ApiError` JSON shape (code/message/status; see backend error handler). Common codes: `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `SERVICE_UNAVAILABLE`, `IMPORT_REJECTED`, `CONFLICT`, `BOT_CHECK_FAILED`.

## Auth / session (CURRENT CODE REALITY)
- `POST /api/auth/demo-token` body `{client_id, display_name?}` -> `{access_token, token_type:"bearer", expires_in, user:{id,email,display_name,tenant_id,role,demo}}`.
  - **ONLY when `DEMO_MODE=true`**. If demo mode off returns 403 `FORBIDDEN`.
  - Mints local HS256 demo token; with DB resolves/bootstraps membership (tenant source of truth).
- `GET /api/auth/me` -> current principal `{id,email,display_name,tenant_id,role,demo}`.
- Backend auth (`backend/app/core/security.py`): verifies Supabase HS256 JWT when `SUPABASE_JWT_SECRET` configured; falls back to local demo-token verification when `demo_mode` or no supabase secret. Claims validated: sub UUID, email, exp, nbf, iss/aud (demo strict; supabase issuer checked when `supabase_url` set). 
- **PRODUCTION GAP (P0):** demo fallback must be disabled in real public production (`DEMO_MODE=false`); also must support Supabase JWKS/asymmetric signing if project uses it (current code is HS256-secret only). Owner/OpenCode must harden before claiming real Supabase auth.

## Tenancy / RBAC
- Tenant/role from memberships (DB source of truth). RLS context set via `set_config(app.tenant_id/user_id/platform_admin, ..., true)`.
- Roles: owner/editor/viewer (see `core/rbac.py`).
- Platform-admin read-all only for server-side `ADMIN_EMAILS` match.

## Projects
- `GET /api/projects` -> `ProjectOut[]`
- `POST /api/projects` body `ProjectCreateIn {name,template,stack?,deadline?,team_size?}` -> `ProjectOut` (201)
- `GET /api/projects/{project_id}` -> `ProjectOut`
- `PATCH /api/projects/{project_id}` body `ProjectPatchIn` -> `ProjectOut`
- `DELETE /api/projects/{project_id}` -> `{deleted:true}` (owner)
- `GET /api/projects/{project_id}/sbom` -> SBOM object
- `GET /api/projects/{project_id}/intelligence?node_kind=&edge_kind=&min_confidence=&max_nodes=&max_edges=` -> intelligence graph payload (real imported-repo analysis; filters are view)
- `POST /api/projects/{project_id}/ai-review` body `{question, provider_mode:"auto"|...}` -> AI review payload (grounded; citations/evidence required; provider/fallback must be labeled honestly)

## Imports / source
- `POST /api/projects/{project_id}/imports/upload` multipart `file` (zip) -> `ImportOut` (201). Turnstile + rate limit. 25MB limit.
- `POST /api/projects/{project_id}/imports/github` body `{url, ref?}` -> `ImportOut` (201). Turnstile + rate limit.
- `GET /api/projects/{project_id}/imports` -> `ImportOut[]`
- `GET /api/projects/{project_id}/imports/diff?base_id=&head_id=` -> `ImportDiffOut` (manifest-hash based)
- `GET /api/imports/{import_id}/tree` -> `{id, tree:[TreeEntry...]}`
- `GET /api/imports/{import_id}/file?path=` -> `ImportFileOut` (safe file read; path traversal guarded)
- Import statuses include quarantined/ready flows; unsafe findings must remain visible (no false "safe").

## Security / scans
- `POST /api/runs/{run_id}/security/scan` body `{scope}` -> `ScanOut` (202-like sync result payload; includes findings/counts/scanners/blocked/simulated)
- `POST /api/runs/{run_id}/security/scan-jobs` body `{scope}` -> job object (in-process/async best-effort)
- `GET /api/security/scan-jobs/{job_id}` / `POST /api/security/scan-jobs/{job_id}/cancel` / `POST /api/security/scan-jobs/{job_id}/retry`
- Scan detail/findings/policy/fix-prompt endpoints also exist under security routes (see `routes/security.py` / schemas). UI must show real scanner status (`ran`/not run/unavailable) and never green-badge missing evidence.

## Spec / proof / runs / providers / traces / integrations / admin
- Spec: `/api/spec/*` (clarify/generate/get/patch/constitution/export/checks). Some demo/no-DB behavior exists; production path requires DB.
- Runs: `/api/runs*` (create/list/get/nodes/actions/log/trace + SSE/stream behavior in route). DB required.
- Proof: `/api/runs/{run_id}/proof`, bundle verify/download/fork/audit verify endpoints.
- Providers/usage/API slots: `/api/providers*`, `/api/apis*`.
- Traces: `/api/runs/{run_id}/traces*` (ingested spans; real data only).
- Integrations: `/api/projects/{project_id}/integrations/github/*` for PR analysis/check-run flows (real only when credentials/permissions configured; otherwise unconfigured/explicit error).
- Admin: `/api/admin/*` platform-admin only.

## Frontend integration notes (Antigravity)
- Use real API base from env (`NEXT_PUBLIC_API_URL` or existing frontend config); no localhost hardcode in deployed build.
- Handle 401 by clearing session and redirecting to sign-in; handle 403/503 with visible honest state.
- Import/scan/AI are async-ish or can fail: render loading/error/quarantine/unavailable states from real responses.
- Do not claim live auth/deploy until OpenCode publishes live HTTPS URL + Supabase config in `40_DEPLOYMENT_STATUS.md`.

## Open questions / to update
- Confirm exact response shapes for security finding detail/history/exports against current schemas before Antigravity wires new UI.
- Confirm Supabase frontend auth mode (hosted Supabase Auth UI/client) and required public env vars once owner provides project.
