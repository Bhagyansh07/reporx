# 02 — TRD (Technical Requirements)

Status: 🟢 ACTIVE.

## 1. Stack

| Layer | Choice | Version | Why |
|-------|--------|---------|-----|
| Frontend | Next.js App Router | 15.x | Antigravity output, RSC, fast |
| UI | TypeScript + Tailwind | 5.x / 3.4 | Speed, consistent tokens |
| Graph | @xyflow/react | 12.x | DAG, custom nodes, minimap |
| Backend | FastAPI | 0.115+ | Async, typed, OpenAPI |
| Validation | Pydantic | v2 | Schema-validated AI output |
| ORM | SQLAlchemy + Alembic | 2.x | Migrations, typed models |
| DB | Postgres (Supabase) | 15 | RLS, auth, storage in one |
| Queue | Redis (Upstash) | REST | Free tier, no server |
| Sandbox | Docker | 24+ | Isolation with caps |
| Errors | Sentry | SDK | Traces + release tracking |
| Tests | pytest, httpx, Vitest | latest | Unit + API |

## 2. Non-functional targets

| Target | Value |
|--------|-------|
| Landing LCP | < 2.5s on 4G |
| API p95 (non-AI) | < 300ms |
| Run start → first node | < 1.5s |
| SSE reconnect | no duplicate events |
| Bundle export (10 nodes) | < 3s |
| Bundle verify | < 3s |
| Max ZIP import | 25MB, 500 files |
| Max file read | 512KB |
| Max scan runtime | 90s |
| Sandbox wall clock | 120s |
| Uptime for demo window | 100% |

## 3. Free-tier constraints (hard)

| Service | Free limit | Impact |
|---------|-----------|--------|
| Vercel Hobby | ~100GB bandwidth, non-commercial | Frontend hosting only |
| Render Free web | 512MB RAM, sleeps after idle | Cold start ~30-50s; keep-warm ping |
| Supabase Free | 500MB DB, 1GB storage, 5GB egress, 2 projects, pauses after 1 week idle | Enough for demo |
| Upstash Free | 250MB, 500K commands/month | Queue + rate limit + checkpoints |
| GitHub Actions | 2000 min/month private | Keep CI under 10 min/run |

No paid tier may be required for the demo.

## 4. Deployment topology

Vercel (Next.js) → Render Free (FastAPI, worker thread in-process) → Supabase (Postgres/Auth/Storage) + Upstash (Redis). Sentry free tier. No Kubernetes, no multi-region.

## 5. Dependency policy

Every new dependency needs: license, size impact, maintenance signal, and a line in this table. Prefer stdlib and existing deps. No dependency for something 30 lines of code can do.

## 6. Browser support

Chrome/Edge 120+, Firefox 120+, Safari 17+. No IE. File System Access API optional; ZIP upload is the fallback.

## 7. Constraints

- Server-side keys only.
- No background worker service on free tier → in-process worker, single concurrency, started by env flag.
- Sandbox may be unavailable in hosted demo → simulated mode, labelled.
- All timestamps UTC ISO-8601.
