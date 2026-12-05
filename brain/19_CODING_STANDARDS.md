# 19 — Coding Standards

Status: 🟢 ACTIVE.

## Naming

| Kind | Convention | Example |
|------|-----------|---------|
| Python files | snake_case | `run_engine.py` |
| TS files | kebab-case | `workflow-graph.tsx` |
| Components | PascalCase | `EvidenceDrawer` |
| Python funcs/vars | snake_case | `compute_proof` |
| TS funcs/vars | camelCase | `computeProof` |
| Classes | PascalCase | `AuditChain` |
| Constants | UPPER_SNAKE | `MAX_ZIP_BYTES` |
| Booleans | question form | `isBlocked`, `hasSecret` |
| DB tables | snake_case plural | `run_nodes` |
| Node keys | snake_case | `security_gate` |

## Formatting and linting

- Python: `ruff check` + `ruff format`. Line length 100.
- TypeScript: ESLint (next config) + Prettier. 2 spaces.
- Both must pass in CI. No `# noqa` or `eslint-disable` without a reason comment.
- Python types required on public functions. `mypy` optional, not a gate yet.

## File organization

- One module per file. Files under ~400 lines; split when larger.
- Backend layering: `api/` → `services/` → `repositories/` → `models/`.
  - Routers: HTTP, auth, validation only.
  - Services: business logic, no SQL strings.
  - Repositories: SQL/ORM only.
- Frontend: `app/` routes, `components/` UI, `lib/` pure logic and clients.
- Tests mirror the source path under `tests/`.

## Imports

- Python: stdlib, third-party, local — three groups, alphabetical.
- TS: external, then `@/` alias, then relative. No `../../..` chains past two levels.

## Errors

- Never `except Exception: pass`.
- Raise typed errors; let the global handler map them to the error envelope.
- Frontend: every `fetch` has a timeout and a typed error branch.

## Comments

- Comment the *why*. The *what* should be readable from names.
- Every non-obvious security decision gets a one-line reason.
- No commented-out code. Delete it; git remembers.

## Data and time

- All timestamps UTC ISO-8601 with `Z`.
- Money as integers (cents). Tokens as integers.
- IDs are UUIDv4 strings unless a table uses bigserial for event ordering.

## Security rules in code

- No secret literals. Ever.
- No `eval`, no `exec`, no dynamic `import` of user input.
- No `shell=True` with interpolated input.
- All file paths from archives go through `safe_join`.
- All model output is validated by Pydantic before use.

## Commit messages

Conventional: `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`.
Body explains the why. One logical change per commit.
