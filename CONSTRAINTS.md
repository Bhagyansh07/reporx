# Constraints

Last reviewed: 2026-12-04 by @Bhagyansh07
Owner: Bhagyansh
Scope: RepoRx (frontend + backend). This file is the quality bar. Do not weaken it to make a change pass.

Read this before writing code. If a check fails, fix the code. Do not move the threshold, skip the test, or add a suppression.

## Floor (always enforced)

- No new suppression comments: `# noqa`, `# type: ignore`, `@ts-ignore`, `eslint-disable`, `nosemgrep`, `gitleaks:allow`, `istanbul ignore`, `Stryker disable`.
- No unimplemented stubs: `throw new Error("Not implemented")`, `pass  # TODO`, empty `catch {}`.
- No skipped or deleted tests without a reason in the commit message.
- No secrets in source, fixtures, logs, screenshots, or commit messages.
- No `eval`, `exec`, or `shell=True` with interpolated input.
- No model output passed into SQL, shell, `eval`, `innerHTML`, or a file path without schema validation.
- This file is not edited in the same commit as the change that was failing it.

## Enforced, with numbers

| Dimension | Rule | Checked by | Runs at |
|-----------|------|-----------|---------|
| Types (TS) | Zero errors | `npx tsc --noEmit` | every edit |
| Lint (TS) | Zero errors | `npm run lint` | every edit |
| Lint (Py) | Zero errors, formatted | `ruff check .` and `ruff format --check .` | every edit |
| Secrets | Zero findings | `gitleaks dir . --redact --no-banner` | every edit |
| Tests | All pass | `pytest -q` and `npm test -- --run` | task end |
| Coverage (changed lines) | ≥ 80% | `pytest --cov=app --cov-report=lcov` + diff | task end, CI |
| Coverage (project) | Must not fall below recorded value | same | CI |
| Security: code | Nothing high or critical | `semgrep scan --config p/owasp-top-ten --severity ERROR --error` | CI |
| Security: deps | Nothing high or critical | `osv-scanner scan source -r .` | CI |
| Security: Python | Nothing high | `bandit -r backend/app -ll` | CI |
| Bundle size (main route JS) | ≤ 300 kB gzip | `npx size-limit` | CI |
| Landing LCP | ≤ 2500 ms | Lighthouse against preview URL | preview deploy |
| Landing CLS | ≤ 0.1 | Lighthouse | preview deploy |
| Accessibility | Zero critical or serious | axe against preview URL, WCAG 2.2 AA | preview deploy |
| Landing Lighthouse perf | ≥ 90 | Lighthouse | preview deploy |
| API p95 (non-AI, local seed) | ≤ 300 ms | `scripts/bench_api.py` | nightly |
| Audit chain | Verify true, tamper false, restore true | `pytest tests/test_audit.py` | CI |
| Bundle round-trip | Export → verify true; 1-byte edit → false | `pytest tests/test_bundle.py` | CI |
| RLS isolation | 0 cross-tenant rows | `pytest tests/test_rls.py` | CI |

Every row names the command that produces the verdict. A dimension with a number and no command is an aspiration, not a constraint.

## Measured, not yet enforced

| Metric | Today | Direction |
|--------|-------|-----------|
| Project coverage | not measured yet | must not fall once recorded |
| API p95 (non-AI) | not measured yet | must not grow |
| Landing bundle | not measured yet | must not grow |

Record the first real number when the backend exists. Empty is honest; an invented number is not.

## Exceptions

| ID | Rule | Path | Reason | Owner | Expires |
|----|------|------|--------|-------|---------|
| — | none | — | — | — | — |

An exception needs an owner and a date within 90 days. No exception may cover secrets, RLS, the audit chain, or the proof block policy.

## Stage placement

| Stage | Command | Budget |
|-------|---------|--------|
| Build (per edit) | types + lint + secrets | < 5 s |
| Verify (task end) | related tests + changed-line coverage | < 90 s |
| Review (PR) | full suite + Semgrep + OSV + bandit | minutes |
| Ship (CI) | everything + Lighthouse + axe on preview | CI only |

Slow checks do not belong in the edit loop. If a check gets disabled because it is slow, that is a placement bug, not a reason to delete the check.

## Guard the bar

At review, read the diff for these five moves and reject them:

1. A threshold was lowered, or a check removed from a stage.
2. A test was skipped, deleted, or had assertions removed.
3. A checker was silenced with a suppression comment.
4. A stub or empty catch replaced real work.
5. A new exception row appeared without discussion.

Tightening the bar is silent. Loosening it is loud.

## Trial run requirement

Before calling any row enforced, run its command against a known violation and a clean control. The violation must fail, the control must pass, and a scanner error must also fail. Do this for coverage, Semgrep severity, axe, and Lighthouse. A report alone does not enforce a number.

## Related

- `brain/10_SECURITY.md` — threat model and security policy
- `brain/13_TESTING.md` — test pyramid and golden paths
- `brain/19_CODING_STANDARDS.md` — naming and layering
- `brain/21_AGENT_SKILLS_PLAYBOOK.md` — where these gates come from
