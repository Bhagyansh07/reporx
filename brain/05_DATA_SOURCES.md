# 05 — Data Sources and Integrations

Status: 🟢 ACTIVE. Keys are BYOK per tenant or platform-level. Never rotate multiple free accounts of one provider.

## 1. Model providers (LLM)

| Slot | Provider | Use | Free tier | Fallback |
|------|----------|-----|-----------|----------|
| 1 | Gemini (Google AI Studio) | spec, strong tier | generous free quota | Groq |
| 2 | Groq | fast tier, repairs | rate limited but fast | OpenRouter |
| 3 | OpenRouter `:free` | model fallback | free models, shared | Ollama |
| 4 | Ollama (local) | offline, private | unlimited, local | template |

Rules: keys encrypted at rest, `key_last4` only, 8s timeout, 2 retries, schema validation, circuit breaker, template fallback.

## 2. Service integrations

| Slot | Service | Use | Free tier | Failure mode |
|------|---------|-----|-----------|--------------|
| 5 | GitHub | repo import | 60 req/h unauth, 5000 with PAT | manual ZIP |
| 6 | Supabase | DB, auth, storage | 500MB, 1GB, 5GB egress | read-only demo |
| 7 | Upstash Redis | queue, rate limit, checkpoint | 250MB, 500K cmd/mo | in-memory queue |
| 8 | Sentry | errors, traces | 5K errors/mo | log only |
| 9 | Resend | build-complete email | 3K/mo, 100/day | skip email |
| 10 | Vercel | preview deploy | Hobby | skip preview |

## 2b. Edge layer — Cloudflare (not an API slot)

Cloudflare is infrastructure in front of the app, not an 11th product API. Detail in `22_EDGE_SECURITY_CLOUDFLARE.md`.

| Piece | Use | Free tier | If absent |
|-------|-----|-----------|-----------|
| DNS proxy + SSL | front Vercel/Render | free | direct origin URLs |
| WAF + Bot Fight | protect auth/import | limited rules | app works, less protected |
| Turnstile | signup/login/import bot check | free | widget hidden, logged |
| AI Gateway | LLM caching, rate limit, logs | core free, 100k logs | direct provider call |
| R2 | `.reporx` bundles | 10 GB-month | Supabase Storage |
| Workers cron | warm-up ping | 100k req/day | GitHub Actions cron |
| Zero Trust Access | `/admin`, previews | free seats `[VERIFY]` | API role check only |

Rules: never cache `/api/*`; SSE must not be buffered; origin accepts only Cloudflare traffic where possible; every edge feature is optional at runtime and reported honestly by `GET /api/meta/config`.

## 3. Free-tier constants (verified)

| Service | Limit | Source |
|---------|-------|--------|
| Supabase Free | 500MB DB, 5GB egress, 1GB storage, 50K MAU, 2 projects, pauses after 1 week idle | supabase.com/pricing |
| Render Free | web 512MB, Postgres 256MB, Redis 25MB, 5GB bandwidth, 500 build min, 25 services | render.com/pricing |
| Upstash Free | 250MB data, 500K commands/month, 10GB bandwidth, 1 database | upstash.com/pricing |
| Vercel Hobby | ~100GB bandwidth, non-commercial | vercel.com/pricing |
| GitHub Actions | 2000 min/month private, unlimited public | docs.github.com |

## 4. Rules

1. One key per provider per tenant. No account rotation.
2. No provider key in the browser, ever. All calls server-side.
3. Every external call writes `api_calls` or `llm_usage` with latency and a redacted error.
4. Every provider has a declared fallback. A missing fallback is a bug.
5. Health is checked on demand from the Providers view, not polled continuously on free tier.
6. If a free quota is exhausted, the slot flips to `down` and the chain continues.
7. Imports never execute remote code at import time.

## 5. Not integrated

Stripe, Twilio, AWS, GCP, Azure, OpenAI (optional BYOK later), any paid-only service. No telemetry beyond Sentry.
