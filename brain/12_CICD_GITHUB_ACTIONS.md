# 12 — CI/CD (GitHub Actions)

Status: 🟢 ACTIVE. Target: free tiers only.

## 1. Hosting

| Piece | Platform | Plan | Note |
|-------|----------|------|------|
| Frontend | Vercel | Hobby | preview per PR |
| Backend | Render | Free web service | 512MB, sleeps when idle |
| Worker | same Render service | in-process thread | `WORKER_INLINE=true` |
| DB/Auth/Storage | Supabase | Free | 500MB, 2 projects |
| Redis | Upstash | Free | 250MB, 500K cmd/mo |
| Errors | Sentry | Free | 5K events/mo |
| Edge | Cloudflare | Free | WAF, Turnstile, AI Gateway, R2, Access — all optional at runtime |

Cold start: Render free sleeps after idle. Mitigation: GitHub Actions cron `*/10 * * * *` hits `/api/health` during the demo window, plus a manual warm-up 5 minutes before.

## 2. `ci.yml` (PR + non-main push)

```
frontend: npm ci, npm run lint, npx tsc --noEmit, npm run build
backend:  pip install -r requirements.txt, ruff check, ruff format --check,
          pytest --cov=app --cov-fail-under=70, bandit -r app -ll
security: gitleaks detect --no-git, trivy fs --severity HIGH,CRITICAL
docker:   docker build backend, trivy image --severity HIGH,CRITICAL
```

Caching: npm and pip. Target total runtime under 10 minutes.

## 3. `cd.yml` (push to main)

```
1. build + push backend image to GHCR (sha tag)
2. alembic upgrade head (staging)
3. Render deploy hook (staging)
4. Vercel production deploy
5. smoke: /api/health, /, POST /api/runs (demo), poll to passed
6. Sentry release + source maps
7. deploy summary comment
```

Fail closed: if smoke fails, do not promote, keep previous release.

## 4. `preview.yml` (PR)

Vercel preview comment. Lighthouse CI on landing: performance ≥ 90, accessibility ≥ 95. Skip backend preview on free tier.

## 5. `nightly.yml`

`pip-audit`, `npm audit --omit=dev`, bundle export + verify round-trip against seeded run, open an issue on failure.

## 6. Environments and secrets

GitHub Environments: `staging`, `production`. Secrets never in repo.

```
NEXT_PUBLIC_API_URL
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
SUPABASE_JWT_SECRET
DATABASE_URL
UPSTASH_REDIS_URL
UPSTASH_REDIS_TOKEN
GEMINI_API_KEY
GROQ_API_KEY
OPENROUTER_API_KEY
GITHUB_TOKEN
SENTRY_DSN
SENTRY_AUTH_TOKEN
RESEND_API_KEY
VERCEL_TOKEN
BUNDLE_SIGNING_KEY
PROVIDER_KEY_SECRET
```

## 7. Branch protection on main

CI green, 1 approval, no direct pushes, conventional commit title, no HIGH/CRITICAL vulnerability, coverage not lower than previous.

## 8. Rollback

- Frontend: Vercel instant rollback.
- Backend: redeploy previous GHCR sha tag.
- DB: forward-only migrations, additive per release, destructive after two releases.
- Bundle signatures: old `key_id` retained for verification.

## 9. Local parity

`docker compose up` runs Postgres + Redis + API + worker for local dev. Frontend runs `npm run dev`. CI uses the same commands as `20_ENV_SETUP.md`.
