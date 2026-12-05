# RepoRx

Mission-control console for AI-assisted builds. You write a brief (or import a
repo), RepoRx produces a spec, walks a visible pipeline, runs a sandboxed build,
scores a proof report, and writes every step into a hash-chained audit log you
can replay and verify offline.

- **One URL, one container.** FastAPI serves the exported Next.js UI at `/` and
  the API at `/api/*`.
- **Zero-key demo works today.** No Supabase, no LLM keys, no paid services.
  Deterministic template output is labelled `demo` everywhere.
- **Real Ollama when you want it.** Add a local model and the same pipeline uses
  it; cloud providers are fallbacks, not requirements.
- **Proof is computed from evidence**, never claimed. The UI separates
  *configured* edge protection from *verified* protection.

## Quick start (self-host, one command)

```bash
docker compose up --build
# UI + API: http://localhost:8000
```

That starts the app, Postgres and Redis. No key is required; the app opens in
the zero-key demo. Optional local model:

```bash
docker compose --profile ollama up --build
docker compose exec ollama ollama pull llama3.2:3b
OLLAMA_BASE_URL=http://ollama:11434 docker compose up
```

With a local Ollama installed outside Docker:

```bash
# PowerShell: $env:OLLAMA_BASE_URL='http://host.docker.internal:11434'
OLLAMA_BASE_URL=http://host.docker.internal:11434 docker compose up --build
```

Compose leaves `OLLAMA_BASE_URL` empty by default, so the UI honestly reports
Ollama as *unconfigured* until you set it; the zero-key template still works.

## Deploy a public URL

### Render (fastest)

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → select the repo. `render.yaml` creates the
   web service and a Postgres database.
3. Open the service URL. The build runs the root `Dockerfile`, which builds the
   UI and serves it from the API.

Free Render services sleep on inactivity, and the free Postgres expires after
30 days. For a durable deployment use a paid plan or point `DATABASE_URL` at
your own Postgres.

### Any Docker host / GHCR

CI builds `ghcr.io/<owner>/<repo>:latest` on every push to `main`
(`.github/workflows/cd.yml`). Run it anywhere:

```bash
docker run -p 8000:8000 -e DEMO_MODE=true ghcr.io/<owner>/<repo>:latest
```

Add `DATABASE_URL`, `PROVIDER_KEY_SECRET`, `BUNDLE_SIGNING_KEY` and provider
keys as environment variables when you want persistence and live models.

### API only

If you delete `out/`/`static/`, the backend keeps its JSON root at `/` and works
as an API-only service. The Streamlit-free UI is optional; the API contract is
in `docs/` and `brain/07_API_CONTRACT.md`.

## Local development

Backend:

```bash
cd backend
python -m venv .venv && . .venv/Scripts/activate   # Windows
pip install -r requirements.txt
python run_dev.py          # http://127.0.0.1:8000
```

Frontend (separate dev server, talks to the API on :8000):

```bash
npm install
npm run dev                # http://localhost:3000
```

Useful commands:

```bash
npm run build              # static export to out/
npm run typecheck
cd backend
$env:PYTHONPATH="."
python -m pytest -q        # keyless suite
python -m scripts.demo_check --base-url http://127.0.0.1:8000
```

Database (optional):

```bash
cd backend
$env:DATABASE_URL="postgresql://user:pass@127.0.0.1:5432/reporx"
python -m alembic upgrade head
python -m scripts.seed
```

## Configuration

All settings are environment variables; names are documented in
`backend/.env.example`. The important ones:

| Variable | Purpose |
| --- | --- |
| `DEMO_MODE` | `true` keeps the zero-key demo and local demo sign-in enabled. |
| `DATABASE_URL` | Empty = in-memory demo. Set for persistence, imports, run history. |
| `PROVIDER_KEY_SECRET` | Encrypts BYOK provider keys at rest. Generate a random value. |
| `BUNDLE_SIGNING_KEY` | Signs proof bundles so they verify offline. |
| `LLM_MODE` | `auto` (default) → Ollama → Gemini → Groq → OpenRouter → template. |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | Local model endpoint and name. |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Optional cloud fallbacks. |
| `CORS_ORIGINS` | Only needed for a separate frontend origin; same-origin deploy leaves it empty. |

Secrets are read server-side and never returned by the API or written to logs.

## Auth and tenancy

- With Supabase configured, the API verifies Supabase JWTs.
- In demo mode, `POST /api/auth/demo-token` mints a local HS256 token bound to a
  stable per-browser `client_id`. The frontend keeps it in memory only.
- Tenant and role always come from the `memberships` table, not from token
  claims. RLS is applied per request.
- **Demo mode is open by design.** Do not put real tenant data behind it. Set
  `DEMO_MODE=false`, configure Supabase, and remove the public demo before
  treating the deployment as private.

## Honest status

Verified in this repo and CI: the keyless test suite, the DB-backed suite, static
UI export, API shapes, audit hash chain, proof scoring, and the zero-key demo.
GitHub Actions builds the all-in-one image, starts it with Postgres, runs
migrations and smokes health, the UI at `/`, demo sign-in, a full run, the audit
chain, history and `meta/config`.

Verified locally: Ollama 0.40.21 with `qwen2.5:0.5b` answered a live
`/api/analyze` (`mode: live`, ~1s) and `/api/providers/ollama/test` returned
`Reachable`; the provider list reports `configured`, not a claim of liveness.

Not verified here because the keys/services are absent or external: live
Supabase/JWKS, live cloud LLM providers, Render deploy, Ollama from inside
Docker or Render, Turnstile, WAF/Access, and R2 persistence. A local Docker run
is also unverified; CI runs the Linux image. The UI reports those as *configured
but unverified* rather than claiming protection.

See `brain/` for the decision log, API contract, security model and task board.
