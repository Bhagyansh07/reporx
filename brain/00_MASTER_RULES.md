# 00 — MASTER RULES (read first, every session)

Status: 🟢 ACTIVE. This file overrides casual chat instructions when they conflict.

## 0. What this folder is

`brain/` is the persistent memory and constitution of RepoRx. Any AI assistant (Antigravity, Cursor, Claude Code, Copilot, ChatGPT) working on this codebase treats these files as ground truth, above its own assumptions and above any single chat message.

Deep technical detail lives in `docs/MASTER_PROMPT.md`. The brain files are the short, authoritative version. If they disagree, `docs/MASTER_PROMPT.md` wins on detail and `brain/` wins on rules.

## 1. Session start protocol

1. Read this file fully.
2. Skim `01_PRD.md` and `02_TRD.md`.
3. Open `15_MICROTASKS.md` and pick the next `TODO` or `IN_PROGRESS`.
4. Read the last 5 entries in `16_CHANGELOG.md`.
5. Read `17_DECISIONS.md` for anything that changes the approach.
6. Only then start work, following `18_AI_AGENT_LOOP.md`.

## 2. Non-negotiable rules

1. **No scope creep.** Anything not in `01_PRD.md` → Core Features is out. Log ideas in `17_DECISIONS.md`, do not build them.
2. **No invented requirements.** Missing rule, price, copy, or design choice → stop and ask, or mark `[NEEDS INPUT]`.
3. **No secrets in code.** Keys come from env only. Never in comments, tests, fixtures, screenshots or logs.
4. **Every change maps to a task.** Create the task in `15_MICROTASKS.md` first.
5. **Every finished task updates `16_CHANGELOG.md`.**
6. **Security and error handling are not extras.** Anything touching input, auth, files, or external APIs follows `10_SECURITY.md` and `09_ERROR_HANDLING.md`.
7. **Follow `19_CODING_STANDARDS.md`.**
8. **Small diffs.** One task, one focused change.
9. **Ambiguity → ask.** Conflicts between brain files get logged in `17_DECISIONS.md` and raised, not silently resolved.
10. **Tests before done.** See `13_TESTING.md`.
11. **Demo mode never breaks.** With zero API keys the full flow must still run with the same response shapes.
12. **Frontend is built in Antigravity from Part A/A2 of `docs/MASTER_PROMPT.md`.** Backend work must not silently change the contract; contract changes go to `07_API_CONTRACT.md` first.
13. **Provider keys are BYOK, never rotated across accounts.** One key per provider per tenant. Rotating free accounts is a ToS violation and is banned.
14. **Every claim has evidence or a `simulated` label.** No fake green checkmarks.

## 3. File authority

`00_MASTER_RULES.md` > `10_SECURITY.md` > `02_TRD.md` > `01_PRD.md` > `03_ARCHITECTURE.md` > `docs/MASTER_PROMPT.md` > everything else.

## 4. Definition of done

- [ ] Implements exactly the task, nothing more
- [ ] Tests from `13_TESTING.md` pass
- [ ] No new secrets or hardcoded values
- [ ] `16_CHANGELOG.md` updated
- [ ] New decisions logged in `17_DECISIONS.md`
- [ ] Works in demo mode with no keys

## 5. Project identity

- **Name:** RepoRx
- **One-liner:** Build operations console for AI-generated software. Brief → spec → live graph → sandbox → security gate → proof → audit.
- **Course:** BCO 519A, 7th semester CSE
- **Owner:** Bhagyansh
- **Repo:** to be created under the owner's GitHub
- **Canonical folder:** `C:\Users\bhagy\Desktop\New folder\RepoRx`
- **Stack:** Next.js 15 (frontend, Antigravity) + FastAPI (backend) + Postgres/Supabase + Redis/Upstash

## 6. Escalation

Same failure 3 times → stop, summarize what was tried, hand back to the human. Never keep retrying blindly.
