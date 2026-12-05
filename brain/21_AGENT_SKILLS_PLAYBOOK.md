# 21 — Agent Skills Playbook (addyosmani/agent-skills)

Status: 🟢 ACTIVE. Source: `https://github.com/addyosmani/agent-skills` (MIT, 26 skills, 5 agent personas, 7 reference checklists). Reviewed 2026-12-04.

This file maps that pack onto RepoRx. We do not copy the prose; we adopt the **gates**. Every gate below is either wired into `CONSTRAINTS.md` or into `15_MICROTASKS.md`.

## 1. What the pack actually is

- 26 portable `SKILL.md` workflows (define → plan → build → verify → review → ship).
- 5 review personas: `code-reviewer`, `test-engineer`, `security-auditor`, `web-performance-auditor`, `accessibility-auditor`.
- 7 checklists: definition-of-done, testing-patterns, security-checklist, performance-checklist, accessibility-checklist, observability-checklist, orchestration-patterns.
- 10 slash commands: `/spec`, `/plan`, `/build`, `/test`, `/constraints`, `/review`, `/webperf`, `/a11y`, `/code-simplify`, `/ship`.
- Install: `npx skills add addyosmani/agent-skills` (any agent) or `agy plugin install https://github.com/addyosmani/agent-skills.git` (Antigravity).

## 2. Skills we adopt, and where they land

| Skill | RepoRx phase | Concrete artifact |
|-------|--------------|-------------------|
| `interview-me` | Phase 0 | `docs/QUESTIONS.md` — 20 questions, one topic at a time |
| `idea-refine` | Phase 0 | rejected-ideas table in `17_DECISIONS.md` |
| `spec-driven-development` | Phase 0 | `docs/MASTER_PROMPT.md` + `brain/01_PRD.md` + spec triad |
| `constraint-driven-development` | Phase 0 | `CONSTRAINTS.md` at repo root |
| `planning-and-task-breakdown` | Phase 0 | `brain/15_MICROTASKS.md` |
| `incremental-implementation` | Build | one task per commit, < ~200 line diff |
| `test-driven-development` | Build | `brain/13_TESTING.md`, test first per task |
| `context-engineering` | Build | `brain/` read order, `18_AI_AGENT_LOOP.md` |
| `source-driven-development` | Build | cite Cloudflare/Supabase/FastAPI docs; `[UNVERIFIED]` tag |
| `doubt-driven-development` | Build | adversarial pass on auth, audit chain, bundle verify, sandbox |
| `api-and-interface-design` | Build | `07_API_CONTRACT.md` is contract-first |
| `security-and-hardening` | Build + Review | `10_SECURITY.md` threat model + `CONSTRAINTS.md` |
| `code-review-and-quality` | Review | five-axis review before merge, ~100 line changes |
| `code-simplification` | Review | Rule of 500, Chesterton's Fence |
| `performance-optimization` | Verify | Lighthouse budgets in `CONSTRAINTS.md` |
| `accessibility-engineering` | Verify | axe gate, WCAG 2.2 AA |
| `browser-testing-with-devtools` | Verify | console/network clean on golden paths |
| `debugging-and-error-recovery` | Verify | reproduce → localize → reduce → fix → guard |
| `observability-and-instrumentation` | Ship | OTel traces, RED metrics, `traces` table |
| `ci-cd-and-automation` | Ship | `12_CICD_GITHUB_ACTIONS.md` |
| `git-workflow-and-versioning` | Ship | conventional commits, atomic changes |
| `documentation-and-adrs` | Ship | `17_DECISIONS.md`, README |
| `shipping-and-launch` | Ship | `14_PRODUCTION_CHECKLIST.md` |
| `deprecation-and-migration` | Ship | additive migrations, no destructive drops in v1 |
| `using-agent-skills` | Meta | this file |

Not adopted: `frontend-ui-engineering` (frontend is Antigravity's job, but its a11y rules still apply).

## 3. Gates we take verbatim

1. **Spec before code, and stop.** Write the spec, list open questions, end the turn. No planning or code in the same turn.
2. **Three-tier boundaries.** Always / Ask first / Never. Already encoded in `10_SECURITY.md` and `CONSTRAINTS.md`.
3. **Threat model first (STRIDE).** Done in `10_SECURITY.md` §1. Every new endpoint re-checks trust boundaries.
4. **LLM output is untrusted input.** Never into SQL, shell, `eval`, `innerHTML`, or a file path. Validate with Pydantic, then encode.
5. **The system prompt is not a security boundary.** Permissions are enforced in code. This is central to RepoRx's own taint-scan story.
6. **No suppression to get green.** New `# noqa`, `eslint-disable`, `@ts-ignore`, `nosemgrep`, `gitleaks:allow`, `.skip`, deleted assertions, or lowered thresholds are review findings.
7. **Scope checks to the diff.** Changed-line coverage, Semgrep on changed paths, mutation on changed files.
8. **Every constraint names its command.** A number with no command is an aspiration.
9. **External opinion required.** At least one constraint not judged by our own tests (Semgrep, OSV, axe, Lighthouse).
10. **Ratchet, don't invent.** Record today's number and refuse to get worse.

## 4. The review fan-out

Before merge or demo tag, run three passes, in this order:

| Pass | Persona | Looks for |
|------|---------|-----------|
| 1 | `code-reviewer` | correctness, naming, layering, dead code, diff size |
| 2 | `security-auditor` | OWASP Top 10, LLM Top 10, IDOR, SSRF, secrets, deps |
| 3 | `test-engineer` | missing tests, weak assertions, coverage of changed lines |

Security findings use the auditor's severity table: Critical/High block, Medium current sprint, Low next, Info optional. Same policy as `10_SECURITY.md` §7. That consistency is deliberate.

## 5. Our own use of RepoRx's thesis

RepoRx claims AI output needs proof. So the build of RepoRx must obey its own rule: every claim in the report has evidence (test output, screenshot, hash, log line). No "works on my machine" without a command and its output.

## 6. Install (optional, per machine)

```powershell
npx skills add addyosmani/agent-skills --list
npx skills add addyosmani/agent-skills --skill spec-driven-development
npx skills add addyosmani/agent-skills --skill security-and-hardening
npx skills add addyosmani/agent-skills --skill constraint-driven-development
```

Antigravity:

```powershell
agy plugin install https://github.com/addyosmani/agent-skills.git
```

Do not install all 26 blindly into a shared global config. Install the five that match the current phase, and keep this file as the map.
