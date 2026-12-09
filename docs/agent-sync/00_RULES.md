# 00_RULES — RepoRx War Room (OpenCode-owned)

## Mission
- Deliver strongest genuinely working, end-to-end, permanently cloud-hosted RepoRx release possible before 2026-12-09 23:59 IST.
- Frontend is already built. DO NOT redesign. No fake AI/scans/metrics/success claims. No temporary laptop tunnel as final hosting.
- Preferred free stack: Cloudflare Pages (frontend), Supabase Auth+Postgres (auth/db), FastAPI in Docker on persistent Linux VM (prefer OCI Always Free only if actual capacity exists), private Ollama + pretrained Qwen, private Cloudflare R2, Redis/durable jobs. Vercel/Railway rejected. No paid resources without explicit owner approval.

## Shared workspace (ONE folder)
- All agents work in the SAME repo directory: `C:\Users\bhagy\Desktop\New folder\RepoRx` (branch `phase0-stabilization`, HEAD `a8b8934` at bootstrap).
- NEVER: `git reset --hard`, `git clean`, `git checkout/switch` while others editing, force-push, blind stash apply, overwrite others' edits, merge unapproved frontend redesign, expose secrets.
- ONLY OpenCode may stage/commit/merge/push/change branches. Commits: stage exact paths after inspection; never `git add -A`.
- Codex/Antigravity may read git status/diffs but must not mutate git index.
- Existing WIP/stashes are protected (`stash@{0}: On phase0-stabilization: wip-ui-redesign-local`).

## Existing uncommitted WIP (recorded at bootstrap, do not overwrite)
- Frontend (Antigravity-owned): `app/globals.css`, `app/icon.svg`, `app/layout.tsx`, `app/page.tsx`, `components/BrandMark.tsx`, `components/CodeViewer.tsx`, `components/Shell.tsx`, `components/docs/DocsShell.tsx`, `components/site/HeroCanvas.tsx`, `components/site/HomeSections.tsx`, `components/site/ProductShowcase.tsx`, `components/site/SiteShell.tsx`, `components/ui.tsx`, `components/workspace/SystemEdge.tsx`, `components/workspace/SystemMapView.tsx`, `components/workspace/SystemNode.tsx`, `lib/graph-mapper.ts`, `lib/site.ts`, `lib/theme.tsx`, `tailwind.config.ts`, plus untracked `components/site/HeroObservatory.tsx`, `components/site/InteractiveMapShowcase.tsx`, `components/site/ObservatoryStory.tsx`, `components/site/ProblemContrast.tsx`, `components/site/SecurityAndAiSections.tsx`, `artifacts/`.
- Codex-owned backend WIP (DO NOT TOUCH without coordination): `backend/app/core/redact.py`, `backend/app/services/ai_review.py`, `backend/tests/test_ai_review_retrieval.py`, `backend/tests/test_imports.py`, `backend/tests/test_redact.py`, `backend/tests/test_security.py`.
- OpenCode will not edit Codex-owned files; will not stage them unless Codex marks stable in `20_CODEX_STATUS.md` and tests pass.

## File ownership
### Antigravity owns
- `app/**`, `components/**`, `lib/**`, `public/**`, frontend styles, frontend-only test files, `next.config.mjs`, frontend visual/interaction config.

### Codex owns
- `backend/app/core/redact.py`
- `backend/app/services/imports.py`, `intelligence.py`, `graph.py`, `ai_review.py`, `llm.py`, `scanners.py`, `security.py`, `github_integration.py`, `proof.py`
- Backend tests specifically covering those modules.

### OpenCode owns
- `backend/app/api/**`, `backend/app/core/**` except `redact.py`, `backend/app/db/**`, `backend/app/models/**`, `backend/app/schemas/**`
- `backend/app/services/tenancy.py`, `projects.py`, `jobs.py`, `queue.py`
- New storage/worker integration modules, Alembic migrations, backend production config
- `Dockerfile*`, `docker-compose*.yml`, GitHub Actions, dependency/lock files
- Cloudflare/Supabase/Oracle/R2 deployment config
- `docs/agent-sync/00_RULES.md`, `10_API_CONTRACT.md`, `40_DEPLOYMENT_STATUS.md`, `50_RELEASE_CHECKLIST.md`

### Shared / cross-boundary
- If a path doesn't match reality, OpenCode updates this file before edits.
- Cross-boundary changes requested in owner's status file. OpenCode resolves interface mismatches.
- Never let Codex and OpenCode edit `backend/app/services/ai_review.py` or `backend/app/core/redact.py` simultaneously. (Currently Codex WIP present; OpenCode will not touch.)

## Coordination protocol
- Status files are the communication bus. Reread dependency docs after every milestone.
- No simultaneous edits to same coordination file.
- Status format:
```
AGENT:
CURRENT TASK:
CURRENT FILES:
FILES MODIFIED:
COMPLETED:
TESTED:
TEST RESULT:
BLOCKED:
REQUEST FROM OTHER AGENT:
NEXT ACTION:
LAST UPDATED IST:
```

## Release rules
- DEMO_MODE=false in actual public production. No demo-token auth bypass in production. No arbitrary demo token accepted as Supabase user.
- Validate JWT signature/issuer/audience/exp/sub; support Supabase JWKS/asymmetric signing where configured.
- No service-role/JWT secrets in browser/chat/logs. Use secure env vars/provider secrets/ignored local files.
- No public PostgreSQL/Redis/Ollama ports. No insecure public admin endpoints.
- No raw untrusted repo execution on host. No fake passing security badge without scan evidence.
- R2 private only; tenant-scoped keys; backend-enforced access. If R2 blocked, use documented persistent VM storage + restart test (do not call it R2).
- Expose real limited capability + honest status for partial modules.

## Git/release (OpenCode only)
- Before staging: read agent status docs, identify active edits, stage only files agents marked stable, verify staged diff, run appropriate tests, commit logical milestones, push authorized branch, verify exact CI run.
- No heavy parallel model downloads + prod docker builds + full pytest simultaneously.
