# 22 — Edge Security (Cloudflare) and Security Agents

Status: 🟢 ACTIVE. Facts verified against `cloudflare.com/plans` and `developers.cloudflare.com/ai-gateway` on 2026-12-04. Anything not verified is tagged `[VERIFY]`.

## 1. Why Cloudflare at all

RepoRx is a security product. Its own public surface should not be naked. Cloudflare sits in front of Vercel and Render for free and gives us four things worth demoing:

1. **Edge WAF + bot protection** in front of auth and import endpoints.
2. **Turnstile** on signup, login, and ZIP/GitHub import — no CAPTCHA images.
3. **AI Gateway** in front of every LLM call — caching, rate limiting, per-request logs, cost visibility, no key in the browser.
4. **Zero Trust Access** on `/admin` and preview URLs so the demo admin is not public.

It is a layer, not a rewrite. The app must still run with Cloudflare removed (see §9).

## 2. Free-tier facts we rely on

| Product | Free allowance | Our use |
|---------|----------------|---------|
| DNS + proxy + Universal SSL | free | front the domains |
| WAF custom rules | limited on Free `[VERIFY count]` | 3 rules: block non-IN on `/admin`, challenge `/api/imports`, rate-limit login |
| Turnstile | free, unlimited | signup, login, import |
| Bot Fight Mode | free | on for the zone |
| Rate limiting rules | limited on Free `[VERIFY]` | auth + import only |
| AI Gateway | core features free: analytics, caching, rate limiting; 100k logs (Workers Free) | all LLM calls |
| Workers | 100k requests/day, 10ms CPU | warm-up cron + health probe |
| R2 | 10 GB-month, 1M Class A, 10M Class B | `.reporx` bundles (no egress fee) |
| Zero Trust Access | free seats `[VERIFY 50]` | `/admin`, preview deploys |
| Security Center | free | posture view for the report |
| Cache + Tiered Cache | free | static assets only, never `/api` |

No paid plan is required. If a rule type is paid-only, drop it and say so in the report; do not fake a WAF.

## 3. Architecture

```
Browser
  |  HTTPS, Turnstile token on auth/import
  v
Cloudflare (DNS proxy, WAF, bot mode, rate limit, cache rules)
  |-- static/  -> Vercel (Next.js)
  |-- /api/*   -> Render (FastAPI, SSE passthrough)
  |-- /admin   -> Cloudflare Access (email OTP / GitHub)
  v
AI Gateway  <-- FastAPI LLM router (server-side keys only)
  v
Gemini / Groq / OpenRouter / Ollama / Workers AI (last resort)
```

Rules:
- `/api/*` is never cached. `Cache-Control: no-store`.
- SSE must pass through: no buffering, no compression on `text/event-stream`, heartbeat every 15s.
- Cloudflare proxy timeout is generous, but the app must still reconnect using `after_seq`.
- The origin only accepts traffic from Cloudflare where possible (shared secret header + IP allowlist) `[VERIFY current ranges]`.

## 4. Turnstile

- Widget on `/signup`, `/login`, and the import form.
- Server verifies the token with `TURNSTILE_SECRET` before creating a user, a session, or an import job.
- Failure → `403 BOT_CHECK_FAILED`, one audit row, no retry loop.
- Token is single-use, expires in 300s. Never stored.
- Demo mode: if `TURNSTILE_SECRET` is missing, the widget is disabled and the UI says `bot check off (demo)` — never a silent bypass in production.

## 5. AI Gateway

Purpose: one choke point for every model call, so cost, latency, caching, and failures are observable without extra code in each provider adapter.

- Base URL: `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/<provider>`
- One gateway per environment (`reporx-dev`, `reporx-prod`).
- Cache: exact-match only, TTL 1h, keyed on prompt hash + model. Never cache a response containing tenant data. Simplest safe rule: cache only the `clarify` and `spec` calls in demo mode.
- Rate limit: per gateway, aligned to `10_SECURITY.md` quotas.
- Logs: 100k free. Store request id, model, tokens, latency, status. Never the prompt body or key.
- Guardrails: optional, billed as Workers AI tokens. Off by default; turn on only for the malicious-README demo and label it.
- DLP: free profiles exist. Do not scan tenant code with them by default; mention as a future toggle.
- Fallback: if the gateway is down, the router calls the provider directly. Gateway is an observability layer, not a hard dependency.

Why this helps the demo: the Providers view can show real per-call latency and cache hits from the gateway, and the cost meter has a second source of truth.

## 6. R2 for bundles

- `.reporx` bundles go to R2 (`reporx-bundles/<tenant>/<run>.reporx`).
- Presigned GET, 5-minute expiry, tenant-scoped key.
- SHA-256 stored in `bundles.sha256`; verify recomputes it.
- Fallback: Supabase Storage if R2 is not configured.
- No public bucket. Ever.

## 7. Access and admin

- `/admin/*` behind Cloudflare Access. Identity header is **not** trusted by the API; the API still checks the Supabase JWT and the `admin` role. Access is defense in depth, not auth.
- Preview deploys: Access policy limited to the owner's email.
- Local demo: no Access; `DEMO_MODE=true`.

## 8. What we do NOT do

- No Cloudflare Worker rewrite of the backend (portability, free CPU limits).
- No WAF rule that inspects JSON bodies (breaks large imports, false positives).
- No caching of authenticated responses.
- No "autonomous security agent" product claim. Our security agent is the `security-auditor` persona plus Semgrep/Gitleaks/OSV — deterministic, auditable, no marketing.
- No multi-account rotation of Cloudflare free tiers.
- No Cloudflare Tunnel as the production origin; only as a local fallback during rehearsal, behind Access.

## 9. Portability rule

Every Cloudflare feature is optional at runtime:

| Feature | If absent |
|---------|-----------|
| WAF / bot mode | app still works, less protected |
| Turnstile | widget hidden, server logs `bot_check=off` |
| AI Gateway | direct provider call |
| R2 | Supabase Storage |
| Access | API role check still enforced |

`GET /api/meta/config` returns which edge features are active, so the UI never claims protection it does not have.

## 10. Demo evidence

For the report and the demo, capture:

- WAF rule list (screenshot) and one blocked request id.
- Turnstile challenge on import, then a successful verified import.
- AI Gateway dashboard: requests, cache hit, p95 latency.
- R2 object listing with the bundle hash matching `proof.report`.
- Access policy on `/admin` and a denied attempt.

Each item is evidence, not a claim. If a feature is unavailable on the free plan, the report says `not enabled` — never `enabled` with no screenshot.

## 11. Env vars

```
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_ZONE_ID=
CLOUDFLARE_AI_GATEWAY_ID=
CLOUDFLARE_R2_BUCKET=reporx-bundles
CLOUDFLARE_R2_ACCESS_KEY_ID=
CLOUDFLARE_R2_SECRET_ACCESS_KEY=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET=
ORIGIN_SHARED_SECRET=
```

All server-side except `TURNSTILE_SITE_KEY`. None returned by any API.
