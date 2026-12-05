# 10 — Security

Status: 🟢 ACTIVE. This file overrides convenience.

## 1. Threat model

| Threat | Vector | Control |
|--------|--------|---------|
| Prompt injection | malicious README/repo text | taint scan, quarantine, instruction text never treated as system input |
| Secret leak | keys in repo or logs | Gitleaks at import, redaction middleware, no key in responses |
| Cross-tenant read | forged tenant id | JWT claim only, RLS on every table, isolation test |
| Zip-slip / bomb | crafted archive | path normalization, size/ratio caps, symlink reject |
| Hallucinated dependency | AI-suggested package | registry existence + age/downloads/typosquat check before install |
| Runaway container | fork bomb, infinite loop | network none, cpu/mem/pids caps, 120s kill |
| Privilege escalation | viewer → owner | RBAC checked server-side, RLS, no client role trust |
| Replay tampering | edited audit row | hash chain verify, signed bundle |
| Key exfiltration | XSS or API leak | keys server-side only, AES-GCM at rest, never returned |
| SSRF via import URL | internal host | host allowlist (`github.com` only) |
| Cost abuse | repeated runs | per-tenant rate limits, quota ledger |

## 2. Auth

Supabase Auth, JWT with `tenant_id` and `role` claims. Verify signature and expiry on every request. No session in localStorage beyond the Supabase client. Refresh handled by Supabase SDK.

## 3. RBAC

| Action | Owner | Editor | Viewer |
|--------|-------|--------|--------|
| View runs | ✓ | ✓ | ✓ |
| Create run | ✓ | ✓ | – |
| Approve risky action | ✓ | ✓ | – |
| Edit policy | ✓ | – | – |
| Manage members | ✓ | – | – |
| Manage provider keys | ✓ | – | – |
| Delete project | ✓ | – | – |

Enforced in middleware and in SQL where relevant. UI hiding is not security.

## 4. Tenant isolation

- `tenant_id` only from JWT, never from body/query.
- RLS on every table with `tenant_id`.
- Service role used only by the worker, scoped to the claimed run's tenant.
- Test creates two tenants, inserts as A, reads as B, expects 0 rows.
- `/security/isolation-check` exposes the result for the demo.

## 5. Secrets

- Provider keys: AES-GCM with `PROVIDER_KEY_SECRET`, per-tenant, `key_last4` only in API.
- Bundle signing: HMAC-SHA256 with `BUNDLE_SIGNING_KEY`, `key_id` stored.
- No secret in the frontend bundle. `NEXT_PUBLIC_*` is public by definition.
- `.env` never committed. `.env.example` lists names only.
- Rotation: new key id, old bundles keep verifying with their key id.

## 6. Sandbox

`--network none`, `--read-only`, tmpfs 64MB, 512MB RAM, 1 CPU, pids 128, non-root, cap-drop ALL, no-new-privileges, 120s timeout, 64KB output cap, no secrets mounted.

Egress requests go through an allowlist proxy and force a human approval. Denied by default.

## 7. Scanners

- Semgrep: `p/owasp-top-ten`, `p/secrets`, `p/javascript`, `p/python`, 90s cap, 500 findings cap.
- Gitleaks: tree + changed files, redact matches.
- Dependency: registry metadata, verdict `ok|unknown|suspicious`, never auto-install.
- RLS: two ephemeral users, per tenant table, cap 20 tables.

Policy: any `critical`/`high` or any secret blocks proof. Medium/low reduce score. Scanner unavailable caps proof at `warn`, never silent pass.

## 8. Human approval

Approval required for: network egress, destructive file ops, deploy, policy change, key add/remove. Blocked node shows reason, Approve, Reject, Why. Decisions are audited with user id and timestamp.

## 9. Data handling

Synthetic demo data only. Auth email is the only PII. No analytics beyond Sentry. No student or patient data. If a user imports a repo, it stays in temp storage and is deleted after the run unless saved explicitly.

## 10. Edge layer

Cloudflare sits in front of the origin: DNS proxy + TLS, WAF custom rules, Bot Fight Mode, Turnstile on signup/login/import, rate limiting at the edge, and Access on `/admin`. It is defense in depth, never the only check — the API still verifies the JWT and the role. AI Gateway fronts LLM calls for logs, caching and quotas, but the router falls back to a direct call if the gateway is down. R2 stores bundles signed and tenant-scoped. Full spec and free-tier facts: `22_EDGE_SECURITY_CLOUDFLARE.md`.

Rule: every edge feature is optional at runtime, and `GET /api/meta/config` reports which are actually active. No claim of protection without a config flag and a screenshot.

## 11. Reporting

Security issues found in this project itself are logged in `17_DECISIONS.md` and fixed before demo. No claims of SOC2/ISO/DPDP certification.
