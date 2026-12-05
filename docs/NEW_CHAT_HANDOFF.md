# RepoRx — New Chat Handoff (paste this whole file)

> Paste this into a fresh chat. It is self-contained. Do not rely on the previous conversation.

---

## 1. What I am building

**RepoRx** — a build operations console for AI-generated software. Brief/repo/folder → spec → live DAG → sandbox → security gate → proof → tamper-evident audit → replayable `.reporx` bundle.

- Course: **BCO 519A**, 7th semester CSE, owner **Bhagyansh** (`Bhagyansh07`).
- This is a focused demo build for review, not a 12-week product.
- Stack: Next.js 15 (frontend, built separately in Antigravity) + FastAPI (backend) + Postgres/Supabase + Redis/Upstash. Free tiers only, ₹0 budget.

**Project root:** `C:\Users\bhagy\Desktop\New folder\RepoRx`

## 2. Read order (do this before writing anything)

1. `brain/README.md` — index and authority order.
2. `brain/00_MASTER_RULES.md` — session protocol, non-negotiables, definition of done.
3. `brain/01_PRD.md` and `brain/02_TRD.md` — scope and stack.
4. `brain/15_MICROTASKS.md` — the task list. Pick the next `TODO`.
5. `brain/16_CHANGELOG.md` — last entries.
6. `brain/17_DECISIONS.md` — decisions and rejected ideas.
7. `docs/MASTER_PROMPT.md` (**v1.2**) — full spec. Phase 0, contract, landing/workspace prompts, backend, CI/CD, demo.
8. `CONSTRAINTS.md` — enforced quality bar (floor, numbers, commands).
9. `docs/QUESTIONS.md` — 24 open questions. Answers are below in §7; anything unanswered stays `[NEEDS INPUT]`.
10. `docs/REPORT_OUTLINE.md` — BCO 519A report mapping.

Authority: `brain/00` > `brain/10_SECURITY` > `brain/02_TRD` > `brain/01_PRD` > `brain/03_ARCHITECTURE` > `docs/MASTER_PROMPT.md` > rest.

## 3. What already exists

Frontend demo (Next.js 15, App Router, TS, Tailwind):

- `app/page.tsx` — VS Code-style dark shell: title bar, activity bar, explorer, tabs (`brief.md`, `spec.json`, `workflow.graph`, `audit.log`, `proof.report`), editor, bottom panel (TERMINAL / PROBLEMS / OUTPUT / APIS), status bar.
- `app/globals.css` — VS Code dark tokens.
- `components/WorkflowGraph.tsx` + `components/BuildNode.tsx` — React Flow DAG, custom nodes, minimap.
- `lib/mock.ts`, `lib/types.ts`, `lib/api.ts` — demo spec/graph, API call with local fallback.
- `components/LeftPanel.tsx`, `components/RightPanel.tsx` — unused leftovers.
- `backend/main.py` — thin shim over `app.main:app`.
- `backend/app/` — `core/` (config, logging, redaction, errors, middleware), `db/` (base, async session, health), `models/` (22 tables), `api/routes/` (health, meta, demo).
- `backend/alembic/` — async env + `0001_initial_schema` + `0002_rls` (22 policies, `app.tenant_id` + `app.user_id`, `reporx_app` role).
- `backend/tests/` — 22 tests: unit suite runs keyless; RLS isolation test runs when `REPORX_TEST_DATABASE_URL` is set. All 22 pass locally against Postgres 16.
- `backend/pyproject.toml` — ruff + pytest config.
- `backend/run_dev.py` — Windows-safe dev server (SelectorEventLoop for psycopg async).
- `docs/ui-mockup.svg`, `README.md`.

Documents:

- `brain/` 00–23 + `README.md`.
- `CONSTRAINTS.md`, `docs/MASTER_PROMPT.md` v1.2, `docs/QUESTIONS.md`, `docs/REPORT_OUTLINE.md`, `docs/NEW_CHAT_HANDOFF.md`.

Verified: `npm install` done, `tsc --noEmit` passes, `next dev` served 200. Backend: `pytest` 22 passed, `ruff check` clean, `ruff format --check` clean, `alembic upgrade → downgrade → upgrade` reversible, `alembic check` reports no drift.

## 4. What is NOT built

- Landing page at `/` (the demo shell currently sits at `/`; it must move to `/workspace/[projectId]`).
- Auth/RBAC, projects/imports/spec, run engine + SSE + checkpoints, audit chain, proof + `.reporx`, security gate (Semgrep/Gitleaks/deps/RLS), BYOK router.
- CI/CD (Part C), seed data (Part D).
- Cloudflare edge layer (optional; `brain/22`).
- Any commit or git repo. Everything is uncommitted files on disk.

## 5. Next task — start here

Milestone 2 in `brain/15_MICROTASKS.md` (Milestone 1 is done):

1. JWT verify (Supabase HS256 secret or JWKS; demo tokens in demo mode).
2. Principal resolution from `memberships` (tenant from DB, JWT claim cross-checked).
3. Tenant bootstrap on first login.
4. RBAC dependency for the 7-row matrix.
5. `GET /tenants/current`, member list/add/patch/remove.
6. Tests: 401/403/404/409 matrix, expired/forged token, cross-tenant read.

Then Milestone 3 (projects/imports/spec), 4 (run engine), 5 (evidence), 6 (security gate), 7 (providers), 8 (deploy/demo).

One task = one sitting. Write the failing test first. Update `brain/15`, `16`, `17` after each task.

## 6. Rules (non-negotiable)

- **Do not rebuild the frontend.** I build it in Antigravity from MASTER_PROMPT Parts A/A2 + `brain/08` + `brain/23`.
- **Do not invent endpoints.** MASTER_PROMPT §5 + `brain/07_API_CONTRACT.md` are the contract. Contract change = update both + `lib/types.ts` + log in `17_DECISIONS.md`.
- **Demo mode must always work with zero keys**, same response shapes, labelled `simulated`.
- **Every claim on screen has evidence or a `simulated` label.** No fake green ticks.
- **Security gate can block proof.** Any critical/high finding or any secret blocks. That is a feature, not a bug.
- **No secrets** in code, logs, fixtures, responses, screenshots, or commits. Provider keys AES-GCM at rest, `key_last4` only.
- **Auth:** the JWT identifies the user only. Tenant and role come from `memberships`, never from the request body (D-025).
- **RLS:** policies read `app.tenant_id`/`app.user_id` set per request. Test as `reporx_app`, not as a superuser (D-022).
- **No multi-account rotation** of free tiers (ToS violation).
- **No scope creep.** New idea → `17_DECISIONS.md` → ask. Do not build.
- **Quality bar:** `CONSTRAINTS.md` is enforced. Do not weaken it to go green.
- **Same failure 3 times → stop** and hand back with what was tried.

## 7. Answers to the 25 questions (locked 2026-12-04)

Full text in `docs/QUESTIONS.md`. Summary:

```
Q1  demo date/format: build full end-to-end product first, then deploy; demo after
Q2  team + roles: solo (owner does backend, Antigravity frontend, docs)
Q3  reviewer sees: everything (live app, code, report, evidence)
Q4  public repo: private GitHub repo, shared with reviewer
Q5  keys available: all eventually, but zero-key demo mode must always work
Q6  Ollama: not installed; live online is primary, install only if a task needs it
Q7  Cloudflare layer: Turnstile + AI Gateway first, WAF/R2/Access if time
Q8  domain: free subdomains first; cheap/free custom domain only if it helps
Q9  deploy stack: Vercel + Render + Supabase + Upstash
Q10 cold start: warm-up cron, no paid always-on
Q11 Docker local: use if available, else labelled simulated sandbox
Q12 offline needed: both online and offline paths must be checked
Q13 auth: Supabase Auth (email/password, JWT)
Q14 two-tenant demo: two seeded accounts + CI isolation test
Q15 seed data: full product — synthetic seed + real GitHub/ZIP import
Q16 retention: keep imports 30 days, delete on request, temp files after run
Q17 scope frozen: P0 frozen + cost meter + present mode
Q18 OTel trace: static trace view (traces table + replay), no live collector
Q19 P1 items: cost meter + present mode (command palette if time)
Q20 Antigravity prompt source: MASTER_PROMPT + brain/08 + brain/23
Q21 report format: 60 pages minimum
Q22 SDLC claim: iterative + spec-driven gates (hybrid framing if template needs it)
Q23 impact line: "Ship AI-built software with proof, not promises."
Q24 paid budget: ₹0
Q25 deadline: none fixed; build phase by phase to completion
```

## 8. Run commands

```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
npm install
npm run dev          # http://localhost:3000

cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# DATABASE_URL set in .env -> Postgres/Supabase
alembic upgrade head
python run_dev.py     # http://localhost:8000  (uses SelectorEventLoop on Windows)
```

Local Postgres without Docker: the machine has PostgreSQL 16 under
`C:\Program Files\PostgreSQL\16`. A private cluster was verified on port 55432
with password `reporx_dev_pw`; start it with `pg_ctl -D
%LOCALAPPDATA%\Temp\opencode\pgdata -o "-p 55432" start`. Full steps in
`brain/20_ENV_SETUP.md` §4.

Checks:

```powershell
npx tsc --noEmit
npm run lint
cd backend
python -m ruff check .
python -m ruff format --check .
python -m pytest -q
# RLS test (needs a migrated Postgres):
$env:REPORX_TEST_DATABASE_URL='postgresql://...'
python -m pytest tests/test_rls_integration.py -q
```

## 9. What I want from you now

Start Milestone 2 (auth and tenancy). Build it, run it, show the test output, then update `brain/15`, `brain/16`, `brain/17`. Do not jump ahead to projects or the run engine. After that slice, tell me exactly what to verify before we continue.

Keep the product identity: **build-run proof + security gate**, not a repo health dashboard, not an architecture explorer, not a chatbot.
