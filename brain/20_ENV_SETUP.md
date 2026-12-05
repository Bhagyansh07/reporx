# 20 — Environment Setup

Status: 🟢 ACTIVE. Everything here must work on Windows 11 for the owner and on Linux for CI.

## 1. Required tools

| Tool | Version | Check |
|------|---------|-------|
| Node | 20 LTS+ | `node -v` |
| npm | 10+ | `npm -v` |
| Python | 3.11+ | `python --version` |
| Docker Desktop | 24+ | `docker --version` |
| Git | 2.40+ | `git --version` |

Optional: `psql`, `redis-cli`, `semgrep`, `gitleaks`.

## 2. Frontend

```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
npm install
npm run dev          # http://localhost:3000
npx tsc --noEmit
npm run build
```

`.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

## 3. Backend

```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python run_dev.py            # http://localhost:8000
```

Use `run_dev.py`, not bare `uvicorn`: psycopg async needs a SelectorEventLoop on
Windows, and `run_dev.py` sets it before uvicorn creates its loop.

`.env` keys (names only; values never committed):

```
APP_ENV=local
DEMO_MODE=true
DATABASE_URL=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=
UPSTASH_REDIS_URL=
UPSTASH_REDIS_TOKEN=
GEMINI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=
OLLAMA_BASE_URL=http://localhost:11434
GITHUB_TOKEN=
SENTRY_DSN=
RESEND_API_KEY=
VERCEL_TOKEN=
BUNDLE_SIGNING_KEY=
PROVIDER_KEY_SECRET=
WORKER_INLINE=true
CORS_ORIGINS=http://localhost:3000
# Edge (optional)
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET=
CLOUDFLARE_AI_GATEWAY_URL=
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_ZONE_ID=
CLOUDFLARE_AI_GATEWAY_ID=
CLOUDFLARE_R2_BUCKET=
CLOUDFLARE_R2_ENDPOINT=
CLOUDFLARE_R2_ACCESS_KEY_ID=
CLOUDFLARE_R2_SECRET_ACCESS_KEY=
ORIGIN_SHARED_SECRET=
ADMIN_EMAILS=
RATE_LIMIT_ENABLED=true
RATE_LIMIT_PER_MINUTE=60
RUNS_PER_HOUR=10
IMPORTS_PER_HOUR=5
```

## 4. Local services

Docker path (preferred when Docker is installed):

```powershell
docker compose up -d     # postgres + redis
```

No Docker? PostgreSQL 16 is already installed at
`C:\Program Files\PostgreSQL\16`. A private cluster was verified on port 55432:

```powershell
$bin  = 'C:\Program Files\PostgreSQL\16\bin'
$data = "$env:LOCALAPPDATA\Temp\opencode\pgdata"

# one time
& "$bin\initdb.exe" -D $data -U postgres --pwfile=<file-with-password> -E UTF8 --locale=C
# every session
& "$bin\pg_ctl.exe" -D $data -l "$env:LOCALAPPDATA\Temp\opencode\pg.log" `
    -o "-p 55432 -c listen_addresses=127.0.0.1" start

# create the database
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U postgres -c "create database reporx"
```

Then in `.env`:

```
DATABASE_URL=postgresql://postgres:<password>@127.0.0.1:55432/reporx
```

Ports: Postgres 5432 (service) or 55432 (private cluster), Redis 6379, API 8000, web 3000.

## 5. Migrations, RLS test, seed

```powershell
alembic upgrade head
alembic check                       # must say: no new upgrade operations

$env:REPORX_TEST_DATABASE_URL='postgresql://postgres:<password>@127.0.0.1:55432/reporx'
python -m pytest tests/test_rls_integration.py -q

python -m scripts.seed
```

Seed creates 3 demo projects: clinic booking, inventory copilot, team workspace.
Specs are synthetic and the script is idempotent. See `backend/scripts/seed.py`.

## 6. Demo mode

`DEMO_MODE=true` and no keys → template output, simulated sandbox, labelled in the UI. This is the default for a fresh clone and the fallback for judging.

## 7. Offline mode

`OLLAMA_BASE_URL` + a pulled model → local generation. No network. Used for the offline rehearsal.

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Port 3000 in use | old dev server | kill node, or `npm run dev -- -p 3001` |
| `psycopg` build error | wrong Python | Python 3.13 is verified working here with `psycopg[binary]>=3.2`. If it still fails, use 3.12. |
| CORS error | origin mismatch | add origin to `CORS_ORIGINS` |
| 401 on every call | JWT secret mismatch | match Supabase project |
| Render cold start | free tier sleep | warm-up cron |
| Docker sandbox unavailable | Docker not running | simulated mode, labelled |
| `alembic` can't find app | wrong cwd | run from `backend/` |

## 9. First-run smoke

1. `GET http://localhost:8000/api/health` → `{"status":"ok"}`
2. `GET http://localhost:3000` → landing renders
3. Create project → run → 12 nodes → proof → export → verify
4. All of the above with no keys set.
5. `python -m scripts.demo_check` → all 8 surfaces PASS (prints PASS/FAIL, never a token).
