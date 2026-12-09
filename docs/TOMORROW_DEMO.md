# RepoRx — College Presentation & Hybrid Live Setup

## Architecture (Laptop-On Hybrid Public Demo)
- **Public Frontend (HTTPS):** `https://reporx.pages.dev` (Cloudflare Pages + `/api/*` edge proxy function in `functions/api/[[path]].js`)
- **Edge Bridge:** Cloudflare Quick Tunnel (`https://*.trycloudflare.com`) locked with `X-Origin-Secret` (`OriginLockMiddleware`)
- **Backend + Local AI (Windows Laptop):** FastAPI (`127.0.0.1:8000` via `scripts/run_backend_win.py` with `WindowsSelectorEventLoopPolicy`) + Local Ollama (`qwen2.5-coder:1.5b-instruct`) + Scanners (`gitleaks`, `semgrep`, `osv-scanner`)
- **Auth + Database:** Supabase `reporx-prod` (`https://tkldozmblacstiwywynl.supabase.co`, JWKS verification, Supabase Pooler `:6543` PostgreSQL 17.12, Alembic head `0007`)

---

## Option A — Recommended: One-Command Hybrid Public Demo (Phone + Projector)

Prerequisites:
- `backend/.env.production.local` configured with Supabase DB pooler URL, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`.
- `ollama` running locally (`qwen2.5-coder:1.5b-instruct` installed).
- `cloudflared` installed and `wrangler` logged in.
- Static build present in `out/` (`npm run build` with `NEXT_PUBLIC_API_URL` empty).

Start everything in one command:
```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
powershell -ExecutionPolicy Bypass -File ".\scripts\start_hybrid_demo.ps1"
```

What this script does automatically:
1. Checks Supabase PostgreSQL (`SELECT 1` over Supabase Pooler `:6543`).
2. Verifies local Ollama (`/api/tags`) and selects `qwen2.5-coder:1.5b-instruct`.
3. Reports host scanner binaries (`gitleaks`, `semgrep`, `osv-scanner`, `trivy`).
4. Launches Cloudflare Quick Tunnel (`trycloudflare.com`) to `127.0.0.1:8000` (avoid restarting repeatedly inside a short window to prevent `trycloudflare.com` 429 rate limits).
5. Sets `API_ORIGIN` and a fresh `ORIGIN_SHARED_SECRET` on Cloudflare Pages and deploys `out/` so secrets activate immediately.
6. Launches local FastAPI with `DEMO_MODE=false` + `OriginLockMiddleware` and verifies both `http://127.0.0.1:8000/api/health` and `https://reporx.pages.dev/api/health`.

Stop cleanly after the demo:
```powershell
powershell -ExecutionPolicy Bypass -File ".\scripts\stop_hybrid_demo.ps1"
```

---

## Option B — Local Laptop Only (`http://localhost:3000` -> `http://127.0.0.1:8000`)

Terminal 1 (Backend):
```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
powershell -ExecutionPolicy Bypass -File ".\scripts\start_local_stack.ps1"
```

Terminal 2 (Frontend dev server):
```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
npm run dev
```

Open `http://localhost:3000` (pass `-UseSupabaseAuth` to `start_local_stack.ps1` to enforce Supabase login locally instead of demo mode).

---

## Important Limitations (Honest)
- **Laptop-dependent hybrid hosting:** Public `https://reporx.pages.dev/api/*` requires the Windows laptop to stay awake with the backend and tunnel running. For independent 24/7 cloud hosting (without OCI), deploy `render.yaml` on Render free/starter tier with `OPENROUTER_API_KEY` or `GEMINI_API_KEY`.
- **Trivy not installed locally:** Reported honestly as `not_run` in Security & Quality (`gitleaks`, `semgrep`, and `osv-scanner` run locally).
- **Security hygiene:** Rotate the Supabase PostgreSQL password before external production exposure if it was previously pasted into chat logs.
