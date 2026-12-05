# brain/ — RepoRx project brain

The persistent memory and constitution for RepoRx. Any AI tool working on this repo (Antigravity, Cursor, Claude Code, Copilot, ChatGPT) reads this folder first and treats it as ground truth.

## Read order

| File | What it holds |
|------|---------------|
| `00_MASTER_RULES.md` | Session protocol, non-negotiables, definition of done |
| `01_PRD.md` | Problem, users, P0/P1 features, out of scope, demo scenarios |
| `02_TRD.md` | Stack, versions, non-functional targets, free-tier limits |
| `03_ARCHITECTURE.md` | Diagram, folder layout, module boundaries, run sequence, state machine |
| `04_DATA_MODEL.md` | 20 tables, relationships, RLS pattern, indexes |
| `05_DATA_SOURCES.md` | 10 integration slots, free limits, fallback rules |
| `06_INGESTION_SPEC.md` | GitHub and ZIP import, zip-slip, bombs, taint, secrets |
| `07_API_CONTRACT.md` | Endpoint index, error envelope, SSE, actions, limits |
| `08_UI_SPEC.md` | Routes, landing sections, workspace layout, tokens, states |
| `09_ERROR_HANDLING.md` | Error taxonomy, provider chain, worker policy, messages |
| `10_SECURITY.md` | Threat model, auth, RBAC, isolation, sandbox, scanners |
| `11_MONETIZATION_SPEC.md` | Conceptual tiers, cost model, guardrails (no billing built) |
| `12_CICD_GITHUB_ACTIONS.md` | Hosting, workflows, secrets, rollback |
| `13_TESTING.md` | Pyramid, golden paths, required tests, CI gate |
| `14_PRODUCTION_CHECKLIST.md` | T-7 to demo day checklist |
| `15_MICROTASKS.md` | Live task list, milestone by milestone |
| `16_CHANGELOG.md` | What changed, newest first |
| `17_DECISIONS.md` | ADR log + rejected ideas |
| `18_AI_AGENT_LOOP.md` | The loop every task follows |
| `19_CODING_STANDARDS.md` | Naming, layering, formatting, commit style |
| `20_ENV_SETUP.md` | Tools, env vars, local services, troubleshooting |
| `21_AGENT_SKILLS_PLAYBOOK.md` | Which addyosmani/agent-skills workflows and personas RepoRx adopts, and where |
| `22_EDGE_SECURITY_CLOUDFLARE.md` | Cloudflare WAF, Turnstile, AI Gateway, R2, Access; portability rules |
| `23_UI_SKILLS_PLAYBOOK.md` | ui-skills.com catalog, design-engineering rules, anti-slop list, review loop |

Also at repo root: `CONSTRAINTS.md` — the enforced quality bar (floor, numbers, commands, exceptions).

## How to use it

1. New session: read `00`, skim `01` and `02`, open `15` for the next task, read the last `16` entries.
2. Before writing code: confirm the task exists in `15`, and read its related spec file.
3. After finishing: update `15`, `16`, and `17` if a decision changed.
4. Never modify a rule file to make a task easier. Change it deliberately and log the change.

## Authority order

`00_MASTER_RULES` > `10_SECURITY` > `02_TRD` > `01_PRD` > `03_ARCHITECTURE` > `docs/MASTER_PROMPT.md` > rest.

Detail lives in `docs/MASTER_PROMPT.md`. Rules live here.

## Ground truth for the demo

- Name: **RepoRx**
- Folder: `C:\Users\bhagy\Desktop\New folder\RepoRx`
- Stack: Next.js 15 + FastAPI + Postgres/Supabase + Redis/Upstash
- Course: BCO 519A, 7th sem CSE
- Demo: brief → spec → live graph → sandbox → security gate → proof → audit → replay
- Non-negotiable: zero keys still works, every score opens evidence
