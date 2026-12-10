# 40_DEPLOYMENT_STATUS - RepoRx (OpenCode-owned)

AGENT: OpenCode
CURRENT TASK: Local demo-ready delivery (owner explicitly declined credential rotation; permission granted to proceed without rotation)
CURRENT FILES: backend/app/core/security.py, backend/app/core/config.py, backend/app/api/deps.py, backend/requirements.txt, backend/tests/test_auth_hardening.py, docker-compose.prod.yml, Caddyfile, docs/agent-sync/*, docs/OWNER_CLOUD_SETUP.md, docs/PRODUCTION_ENV_VARS.md, docs/TOMORROW_DEMO.md, scripts/start_college_demo.ps1, scripts/start_local_stack.ps1
FILES MODIFIED (OpenCode this session): docs/agent-sync/00_RULES.md,10_API_CONTRACT.md,20_CODEX_STATUS.md,30_ANTIGRAVITY_STATUS.md,40_DEPLOYMENT_STATUS.md,50_RELEASE_CHECKLIST.md; backend/app/core/security.py; backend/app/core/config.py; backend/app/api/deps.py; backend/requirements.txt; backend/tests/test_auth_hardening.py; docs/OWNER_CLOUD_SETUP.md; docs/PRODUCTION_ENV_VARS.md; docs/TOMORROW_DEMO.md; scripts/start_college_demo.ps1; scripts/start_local_stack.ps1; docker-compose.prod.yml; Caddyfile
COMPLETED:
- Rechecked baseline: phase0-stabilization @ a8b8934 == origin; stash@{0} preserved; no destructive git.
- Supabase reporx-prod (tkldozmblacstiwywynl) ACTIVE_HEALTHY/linked. Alembic migrations applied to head 0007.
- Cloudflare Wrangler authenticated. Pages project created: `reporx` (https://reporx.pages.dev/ reserved; no deployment yet).
- P0 auth hardening in code (local): Supabase JWT via HS256 secret or JWKS (RS256/ES256), issuer/audience/exp/sub validation; demo tokens rejected when DEMO_MODE=false.
- Prod deploy prep artifacts: docker-compose.prod.yml (VM disk fallback, no R2, no public DB/Redis/Ollama), Caddyfile.
- Local demo prep artifacts: docs/TOMORROW_DEMO.md, scripts/start_college_demo.ps1, scripts/start_local_stack.ps1.
TESTED:
- PASS: python -m pytest -q backend/tests/test_auth_hardening.py backend/tests/test_security.py (3 passed, 2 skipped)
- PASS: python -m pytest -q backend/tests/test_redact.py backend/tests/test_imports.py backend/tests/test_ai_review_retrieval.py (25 passed, 4 skipped)
- PASS: ruff check (selected OpenCode files)
- PASS: npx tsc --noEmit
- PASS: Supabase DB connect `select 1` (remote). Alembic head 0007.
- PASS: Cloudflare Pages project list shows reporx.
TEST RESULT: targeted/local checks pass; no full DB-backed pytest, no Docker runtime, no public E2E.
BLOCKED:
- O1: Owner explicitly declined DB credential rotation (risk accepted by owner). Previous chat exposure remains unrotated.
- O4: no always-on backend host. OCI Always Free blocked (card verification) and owner declined card. R2 skipped - VM disk fallback only.
- Docker Desktop daemon not running locally; cannot run compose build now.
- No HTTPS backend deployed; Pages cannot be wired to real API yet.
- Codex/Antigravity WIP not declared stable; OpenCode cannot stage/commit blindly.
REQUEST FROM OTHER AGENT:
- Codex: update docs/agent-sync/20_CODEX_STATUS.md with stable/tested files.
- Antigravity: update docs/agent-sync/30_ANTIGRAVITY_STATUS.md with stable/tested frontend files.
NEXT ACTION:
- Run local demo stack (Docker or local script) when Docker/terminal started by owner; fix only blocking runtime issues. If an always-on host is provided, deploy with docker-compose.prod.yml.
LAST UPDATED IST: 2026-12-09

## LIVE VERIFICATION - 2026-12-10 (OpenCode)
- [PASS] Public frontend https://reporx.pages.dev/ returns 200.
- [PASS] https://reporx.pages.dev/api/health returns 200: status=ok, env=production, demo_mode=false, database=ok, version=0.15.1.
- [PASS] Edge auth gate: /api/projects -> 401 without JWT; /api/admin -> 404; POST /api/auth/demo-token -> 404.
- [PASS] /app/ returns 200 on the public URL.
- [PASS] /api/meta/config reports Supabase auth, Ollama live (qwen2.5-coder:1.5b-instruct), RLS/storage=supabase, origin_lock enabled.
- HONEST: full signup -> import -> map -> AI -> scan -> report E2E and phone E2E were not re-run in this session; they remain the next verification gate.
- HONEST: the live API origin is the owner's machine (hybrid mode); laptop-off availability still requires a hosted origin.
- README/LICENSE/SECURITY.md professionalized; repo metadata + live link added.
