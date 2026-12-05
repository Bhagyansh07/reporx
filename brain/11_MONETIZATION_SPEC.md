# 11 — Packaging and Cost

Status: 🟢 ACTIVE. Renamed from "Monetization" because this build has no billing.

## 1. Tiers (conceptual only, not implemented)

| Tier | Who | Limit |
|------|-----|-------|
| Demo | anyone, no signup | 3 runs, synthetic data, watermarked proof |
| Student | verified email | 50 runs/month, BYOK |
| Team | small team | 500 runs/month, shared policy, seats |

No payment integration in this build. No pricing page claims a real price. The landing page does not sell.

## 2. Cost model

| Item | Free allowance | Mitigation |
|------|----------------|------------|
| LLM tokens | provider free tier | tier routing, context slicing, template fallback |
| Postgres | 500MB | 30-day bundle expiry, temp files not in DB |
| Redis | 500K cmd/mo | one event per node, not per token |
| Bandwidth | Render 5GB, Vercel 100GB | compressed JSON, no images in repo |
| Actions | 2000 min/mo | cache deps, single job where possible |

## 3. Guardrails

- Per-tenant run limit: 10/hour.
- Per-run token cap: 40K input, 8K output.
- Per-run cost estimate shown in the status bar.
- Hard stop when cap reached: node fails with `BUDGET_EXCEEDED`.
- No silent paid overage. If a free quota is exhausted, the slot flips to `down`.

## 4. Demo-day economics

Total expected spend: ₹0. Everything runs on free tiers plus local Docker. If Render cold start is a risk, a GitHub Actions cron pings `/api/health` every 10 minutes during the demo window.

## 5. What is not built

Billing, invoices, taxes, trials, coupons, referral programs, seat management beyond a role field, usage-based invoicing.
