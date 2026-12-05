# 14 — Production / Demo Checklist

Status: 🟢 ACTIVE. Copy this list into the issue tracker; do not mark done from memory.

## 1. T-7 days — scope freeze

- [ ] `01_PRD.md` Core Features frozen; nothing added after this point
- [ ] Demo scenarios fixed (6 in PRD §8)
- [ ] Team roles written down (owner, frontend, backend)
- [ ] Report outline mapped to features

## 2. T-5 days — backend complete

- [x] All P0 endpoints implemented and contract-tested
- [x] Migrations run clean from empty DB (`0001` -> `0006`, verified on a throwaway database)
- [x] RLS enabled on every `tenant_id` table, isolation test green
- [x] Audit chain verify + tamper + restore green
- [x] Proof score + block policy green
- [x] `.reporx` export → verify round-trip green
- [x] Security gate: SAST, secrets, deps, RLS with fixtures
- [ ] BYOK chain with fallback + circuit breaker (code + keyless tests done; live key chain needs keys)

## 3. T-4 days — deploy

- [ ] Supabase project created, schema migrated
- [ ] Upstash database created
- [ ] Render service deployed, `/api/health` 200
- [ ] Vercel frontend deployed, env vars set
- [ ] CORS allowlist correct
- [ ] Cold-start warm-up cron active
- [ ] Sentry receiving a test error
- [x] Seed script produces the 3 demo projects (idempotent test green)

## 4. T-3 days — frontend integration

- [ ] Landing at `/` with all sections
- [ ] Workspace at `/workspace/[id]` loads real run
- [ ] SSE live updates, reconnect with `after_seq`
- [ ] Evidence drawer for every node
- [ ] Finding → node mapping
- [ ] Tamper demo in UI
- [ ] Export + verify in UI
- [ ] Empty / loading / error / blocked states
- [ ] No console errors

## 5. T-2 days — rehearsal

- [ ] Full 5-minute script run 3 times, no dead end
- [x] Zero-key run works end to end (`scripts/demo_check` passed all 8 surfaces on a local server)
- [ ] Network-off rehearsal works (local Ollama or template)
- [ ] Two-tenant isolation shown or logged
- [ ] Kill worker mid-run, resume, no duplicate events
- [ ] Kill provider key, fallback engages visibly
- [ ] Projector test: 1920×1080, 1366×768, zoom 125%
- [ ] Backup recording of the demo exists

## 6. T-1 day — freeze

- [ ] No new deps
- [ ] No schema changes
- [ ] `main` green, tagged `v1.0-demo`
- [ ] Secrets rotated if ever pasted in chat
- [ ] `.env` files not committed
- [ ] Demo data reset to a known state
- [ ] Screenshots for the report captured

## 7. Demo day

- [ ] Services warm 15 min before
- [ ] `/api/health` and `/` checked
- [ ] Browser zoom and tabs pre-set
- [ ] Fallback recording ready
- [ ] One person drives, one person narrates
- [ ] Timer visible

## 8. After

- [ ] Run log archived
- [ ] Report screenshots inserted
- [ ] Post-mortem: what broke, what to fix in v1.1
- [ ] Repo made public if allowed, README finalized
