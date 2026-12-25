<div align="center">

<img src="app/icon.svg" alt="RepoRx" width="64" height="64" />

# RepoRx

**Understand the architecture behind your code.**

Turn a repository into an interactive system map, inspect the exact source behind
every node, run deterministic security checks, and ask grounded questions with
citations back to files and lines.

[**Live demo**](https://reporx.pages.dev) · [Documentation](https://reporx.pages.dev/docs/) · [Report a bug](https://github.com/Bhagyansh07/reporx/issues)

![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-Supabase-3ECF8E?logo=supabase&logoColor=white)
![Ollama](https://img.shields.io/badge/AI-Ollama-000000?logo=ollama&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue)

![RepoRx System Map](public/atlas/workspace.webp)

</div>

## Why RepoRx

Most tools give you a file tree and a search box. RepoRx answers the question
that actually matters when you inherit a codebase: **how does this thing work,
and what evidence backs that claim?**

- **System Map** — services, modules, routes and data stores connected by real
  imports and calls, not a hand-written diagram.
- **Code Explorer** — click a node, land on the file and line that defines it,
  with symbols and references alongside.
- **Grounded AI** — answers are generated from retrieved source and returned
  with citations. A deterministic template fallback is labelled `demo`, never
  disguised as a model answer.
- **Security pass** — secret, SAST, dependency and RLS findings mapped to
  `file:line`; critical or high findings block the proof instead of being hidden.
- **Audit trail** — every step is written into a hash-chained log that can be
  verified offline.
- **Honest status** — the UI distinguishes *configured* from *verified*. Edge
  protection, scanners and model liveness are reported as facts, not claims.

## Screenshots

| System Map | Code Explorer |
| --- | --- |
| ![System Map](public/atlas/workspace.webp) | ![Code Explorer](public/atlas/source.webp) |

| Security findings | AI insights with citations |
| --- | --- |
| ![Security](public/atlas/security.webp) | ![AI insights](public/atlas/insights.webp) |

## How it works

```
GitHub URL or ZIP
      │
      ▼
┌─────────────┐   parse + redact   ┌──────────────┐
│ Ingestion   │ ─────────────────▶ │ Evidence store│
└─────────────┘                    └──────┬───────┘
                                          │
              ┌───────────────────────────┼───────────────────────────┐
              ▼                           ▼                           ▼
      ┌──────────────┐           ┌──────────────┐           ┌──────────────┐
      │ System Map   │           │ Security     │           │ AI retrieval │
      │ + Code index │           │ checks       │           │ + citations  │
      └──────┬───────┘           └──────┬───────┘           └──────┬───────┘
             └───────────────────────────┼───────────────────────────┘
                                         ▼
                              ┌────────────────────┐
                              │ Proof + audit log  │
                              └────────────────────┘
```

**Stack:** Next.js static export · FastAPI · PostgreSQL (Supabase) · SQLAlchemy
+ Alembic · Supabase Auth (JWT/JWKS) · Ollama for local models · Cloudflare
Pages for hosting.

## Live deployment

| Layer | Where |
| --- | --- |
| Frontend | [reporx.pages.dev](https://reporx.pages.dev) on Cloudflare Pages |
| API entry | `/api/*` on the same origin, handled by a Pages Function proxy |
| API origin | Private FastAPI service — never exposed directly |
| Database | Supabase Postgres with row-level security |
| Models | Ollama (`qwen2.5-coder:1.5b-instruct`) by default, cloud providers optional |

The Pages Function forwards only allowlisted `/api/*` routes to a private
origin, adds the shared origin secret server-side, and requires a real Supabase
JWT for non-public routes. Admin, demo-token and internal debug routes return
`404` at the edge.

> **Availability:** the public API origin currently runs on the owner's machine.
> If that machine is offline, the frontend still loads and honestly reports the
> API as unavailable — nothing is faked. See
> [`render.yaml`](render.yaml) and [`docker-compose.prod.yml`](docker-compose.prod.yml)
> for always-on deployment options.

## Quick start

### Docker (UI + API + Postgres + Redis)

```bash
docker compose up --build
# UI + API: http://localhost:8000
```

No API key is required. The app starts in the labelled zero-key demo; the UI
keeps the demo badge visible.

Add a local model:

```bash
docker compose --profile ollama up --build
docker compose exec ollama ollama pull qwen2.5-coder:1.5b-instruct
OLLAMA_BASE_URL=http://ollama:11434 docker compose up
```

### Local development

Backend:

```bash
cd backend
python -m venv .venv && . .venv/Scripts/activate   # Windows
pip install -r requirements.txt
python run_dev.py                                  # http://127.0.0.1:8000
```

Frontend (separate dev server, proxies to the API on `:8000`):

```bash
npm install
npm run dev                                        # http://localhost:3000
```

Useful commands:

```bash
npm run build          # static export to out/
npm run typecheck
cd backend
python -m pytest -q    # keyless + DB-backed suites
python -m alembic upgrade head
python -m scripts.demo_check --base-url http://127.0.0.1:8000
```

## Configuration

Settings are environment variables; the full list is in
[`backend/.env.example`](backend/.env.example). The important ones:

| Variable | Purpose |
| --- | --- |
| `DEMO_MODE` | `true` enables the zero-key demo and local demo sign-in. Must be `false` in production. |
| `DATABASE_URL` | Empty = in-memory demo. Set for persistence, imports and history. |
| `SUPABASE_URL` / `SUPABASE_JWT_*` | Supabase project and JWT/JWKS verification. |
| `PROVIDER_KEY_SECRET` | AES-GCM key for encrypting BYOK provider keys at rest. |
| `BUNDLE_SIGNING_KEY` | Signs proof bundles so they verify offline. |
| `LLM_MODE` | `auto` (default) → Ollama → Gemini → Groq → OpenRouter → labelled template. |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | Local model endpoint and name. |
| `CORS_ORIGINS` | Only needed when the UI is served from a different origin. |
| `ORIGIN_SHARED_SECRET` | Rejects direct-origin calls that bypass the edge proxy. |

Secrets are read server-side, encrypted at rest where applicable, and never
returned by the API or written to logs. `NEXT_PUBLIC_*` values are public by
definition and must never contain a secret.

## Auth and tenancy

- Supabase JWTs are verified with JWKS (RS256/ES256) or a configured HS256
  secret; issuer, audience, expiry and subject are checked.
- The demo token endpoint is disabled when `DEMO_MODE=false` and is additionally
  blocked at the edge.
- Tenant and role always come from the `memberships` table, never from token
  claims. RLS is applied per request.
- Cross-user tenant isolation is covered by the test suite.

## Security

- Imported ZIPs are parsed with zip-slip and zip-bomb guards; archives and
  source are capped before extraction.
- Secrets found during import are redacted before storage and never re-emitted.
- API responses and logs pass through redaction middleware.
- Self-hosted deployment keeps Postgres, Redis, Ollama and the sandbox off the
  public network; only the reverse proxy is published.
- To report a vulnerability, use GitHub's private security advisory flow. Please
  do not open a public issue with exploit details — see
  [`SECURITY.md`](SECURITY.md).

## Tests and CI

| Check | What it proves |
| --- | --- |
| Backend (ruff + alembic + pytest) | Lint, schema migrations and keyless/DB-backed suites |
| Frontend (tsc + build) | Type safety and a complete static export |
| Backend image scan | Trivy HIGH/CRITICAL gate on the container |
| Secret scan | Gitleaks across history |

CI runs on pull requests and pushes to non-`main` branches; pushes to `main`
trigger the container build and end-to-end smoke workflow (`cd.yml`), while
`nightly.yml` and `warmup.yml` run on schedules.

## Deployment options

1. **Cloudflare Pages + private origin (current)** — static UI on Pages, Pages
   Function proxy to the FastAPI origin. Best for a zero-cost demo.
2. **Single container** — `docker compose up --build` or the image built by
   `.github/workflows/cd.yml`, served at one URL on port `8000`.
3. **Render blueprint** — [`render.yaml`](render.yaml) creates a free web
   service and Postgres. Free services sleep on inactivity and the free database
   expires, so this is a demo tier, not always-on.
4. **VM / Docker host** — [`docker-compose.prod.yml`](docker-compose.prod.yml)
   plus [`Caddyfile`](Caddyfile) for a persistent self-hosted deployment.

## Honest limitations

- The hybrid live demo depends on the owner's origin machine being online.
  Laptop-off persistence is only claimable with a hosted API + database.
- Semantic understanding is bounded by the parser and the model. Citations show
  *where* a claim comes from; they do not guarantee the claim is correct.
- Optional scanners (Semgrep, Trivy, OSV-Scanner) only run when installed. An
  unavailable scanner is reported as unavailable, never as a pass.
- Turnstile, WAF rules and Cloudflare Access are configuration-dependent and are
  shown as *configured*, not *verified*, until checked in the dashboard.

## Documentation

- [`docs/`](docs/) — setup, demo runbook, deployment and release notes
- [`brain/`](brain/) — product spec, data model, API contract, security model
- [Live docs](https://reporx.pages.dev/docs/) — guides and API overview

## License

[MIT](LICENSE) © 2026 Bhagyansh Chandel
