# 50_RELEASE_CHECKLIST — RepoRx (OpenCode-owned)

LAST UPDATED IST: 2026-12-09 (bootstrap)

Legend: [PASS] [FAIL] [PARTIAL] [BLOCKED] [PENDING]

- [PASS] Git/WIP preserved — no reset/clean/force-push/stash-apply/checkout. WIP + stash@{0} present.
- [PASS] Shared coordination initialized — docs/agent-sync created; ownership/rules/contract/status files written.
- [PARTIAL] API contract published — factual draft from current code in `10_API_CONTRACT.md`; needs updates as integration/auth hardening lands.
- [FAIL] Backend JWT secure for production — current code supports HS256 demo/Supabase-secret path but still demo-fallback logic exists and no JWKS/asymmetric Supabase verification; DEMO_MODE must be false in prod.
- [BLOCKED] Supabase verified — no Supabase project/access/credentials provided.
- [BLOCKED] Database/RLS verified on production Supabase — blocked by missing project/DB access.
- [PARTIAL] Import verified — local code/tests exist (including uncommitted Codex WIP); no fresh full E2E/release verification recorded this session.
- [PARTIAL] Architecture verified — graph/intelligence code exists; no fresh deployed/browser E2E.
- [PARTIAL] Source navigation verified — code exists; no fresh deployed/browser E2E.
- [PARTIAL] AI verified — local Ollama grounded path evidenced earlier; not deployed/production-verified; must remain honestly labeled.
- [PARTIAL] Scanners verified — scanner code exists; no clean release E2E; unavailable scanners must be reported honestly.
- [PARTIAL] Reports verified — report/proof endpoints exist; no fresh deployed E2E.
- [BLOCKED] Backend live HTTPS — no OCI/VM/cloud access.
- [BLOCKED] Cloudflare Pages live — no Cloudflare access/token/project.
- [BLOCKED] Browser E2E passed (deployed) — no deployed environment.
- [BLOCKED] Data persists after restart (deployed) — no deployed environment.
- [BLOCKED] CI green on release SHA — no release commit pushed this session; prior CI green on 8d07f34 only.
- [PENDING] Rollback documented — to be written with deploy docs.

## Evidence notes
- Access check: GitHub authenticated (`Bhagyansh07`); Cloudflare/Supabase/OCI creds+CLIs missing; Docker daemon not running.
- Existing local evidence (prior): tsc/build passed; targeted pytest passed; DB-backed pytest previously 132 passed but latest numeric summary capture unclean (exit 0 observed).
