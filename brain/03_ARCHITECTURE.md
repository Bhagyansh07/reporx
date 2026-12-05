# 03 — Architecture

Status: 🟢 ACTIVE.

## 1. Diagram

```
Browser (Next.js 15)
  |  JWT (Supabase)
  v
Next.js route handlers / proxy  -----------> Vercel
  |  /api/*
  v
FastAPI  ----------------------------------> Render Free
  |-- Supabase Postgres (RLS on tenant_id)
  |-- Supabase Auth (JWT) + Storage (bundles)
  |-- Upstash Redis (queue, rate limit, checkpoints)
  |-- LLM router (Gemini -> Groq -> OpenRouter -> Ollama -> template)
  |-- scanners (Semgrep, Gitleaks, registry API)
  v
Worker (in-process thread on free tier, separate process locally)
  v
Sandbox (Docker: no network, read-only, 512MB, 1 CPU, 120s)
```

## 2. Target folder structure

```
RepoRx/
  app/                      # Next.js routes (landing + workspace)
  components/               # UI components
  lib/                      # api client, types, mock
  brain/                    # this folder
  docs/                     # MASTER_PROMPT, report outline, handoff
  backend/
    app/
      main.py
      core/                 # config, security, redact, crypto
      api/                  # routers
      models/               # SQLAlchemy
      schemas/              # Pydantic
      services/             # planner, spec, llm, queue, worker, sandbox,
                            # proof, audit, bundle, imports, security, apimesh
      db/migrations/
    tests/
    scripts/seed.py
    Dockerfile
  .github/workflows/
```

## 3. Module boundaries

| Module | Owns | Must not |
|--------|------|----------|
| `api/` | HTTP, auth, validation | Business logic |
| `services/planner` | brief → spec + graph | Touch DB directly |
| `services/worker` | run state machine | Call HTTP routes |
| `services/audit` | hash chain | Know about HTTP |
| `services/bundle` | zip + verify | Execute code |
| `services/security` | scanners, mapping | Auto-fix code |
| `services/llm` | provider chain | Store plaintext keys |

Rule: routers call services, services call repositories, repositories own SQL.

## 4. Run sequence

```
Client        API          Queue        Worker        DB/Redis       Sandbox
  | POST /runs  |             |            |              |              |
  |------------>| insert run  |            |              |              |
  |<-- 202 -----| enqueue --->|            |              |              |
  | GET events  |             | claim ---->|              |              |
  |<== SSE =====|=============|============| node update  |              |
  |             |             |            |------------->|              |
  |             |             |            | run cmd ------------------>|
  |             |             |            |<---------- output --------|
  |             |             |            | audit append |              |
  |<== node ===============================|              |              |
```

## 5. State machine

`queued → running → (blocked → running) → passed | failed | cancelled`

Rules:
- Only `running` can move to `blocked`, `passed`, `failed`.
- `blocked` requires an approval row.
- `failed` is terminal; retry creates a new attempt counter, same run.
- `cancelled` is terminal, worker checks a cancel flag between nodes.

## 6. Frontend state

Server state via fetch + SSE. No global store beyond a thin run context. Graph nodes derived from API, never local truth.

## 7. Failure isolation

- LLM down → template fallback, run continues.
- Scanner missing → gate marks `unavailable`, proof capped at `warn`.
- Sandbox missing → simulated evidence, labelled.
- Redis down → in-memory queue for demo, logged loudly.
- DB down → 503, no partial writes.
