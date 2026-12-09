# RepoRx — Final QA & Release Report

**Release Branch:** `phase0-stabilization`  
**Public Frontend:** `https://reporx.pages.dev`  
**Runtime Mode Tested:** Hybrid Public Demo (`reporx.pages.dev` -> Cloudflare Pages `/api/*` Origin-Locked Edge Proxy -> Cloudflare Quick Tunnel -> Local FastAPI `v0.15.1` (`DEMO_MODE=false`) -> Local Ollama `qwen2.5-coder:1.5b-instruct` -> Supabase `reporx-prod` PostgreSQL 17.12 Pooler `:6543`)

---

## 1. End-to-End Verification Matrix (Real Backend + Real Browser)

All checks below executed against `https://reporx.pages.dev` with **zero mocked backend/Supabase API responses** in the acceptance suites.

| Feature | Actual Live Test | Result | Root Cause Found / Action Taken | Verified Latency / Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **Landing & Public Navigation** | Desktop (`1280x840`) & Mobile (`390x844`) load + horizontal overflow check + `/api/health` | `PASS` | Verified `0` horizontal overflow desktop/mobile; `demo_mode: false`, `database: ok` | `homepage_load`: `556 ms` (8.4s / 5.1s Playwright smoke); `01_landing_signup_login.webm` |
| **Documentation & SEO** | All 42 doc routes checked in browser + metadata title/description assertions on core docs | `PASS` | Added per-route `generateMetadata` on `app/docs/[slug]/page.tsx`, aligned limits (`MAX_FILES = 2500`, `MAX_ZIP_BYTES = 25 MB`), parser-depth honesty, and snapshot vs. scan docs | `42/42` HTTP 200, `0` mobile overflow; `09_docs_and_mobile.webm` |
| **Legal & Privacy** | Navigated to `/legal/privacy/` + subprocessor disclosure | `PASS` | Preserved honest deployment/owner notes and configuration disclaimers | Verified in `tests/e2e/acceptance.spec.ts` |
| **Supabase Auth & Tenancy** | Email signup -> `/app/` boot -> refresh persistence -> cross-tenant project access (`404`) -> cleanup | `PASS` | Live signup & login confirmed via Supabase `reporx-prod` JWKS verification | `signup_to_workspace`: `5583 ms`; `cross_tenant_status`: `404`; `10_complete_user_journey.webm` |
| **GitHub Repository Import** | Live import of public `https://github.com/pypa/sampleproject` on Desktop & Mobile | `PASS` | Verified HTTP `201` on `/imports/github`, full 7-stage pipeline completion, and node rendering | Desktop `46.5s` & Mobile `44.4s` full flow; `02_multiple_projects_import.webm` |
| **ZIP Archive Import & Recovery** | Multi-file ZIP upload (`app/main.py`, `app/service.py`, `app/models.py`, `app/utils.py`, `frontend/App.tsx`) | `FIXED_AND_RETESTED` | Fixed stale `activeProjectId` race (`Project not found` / `0/7`) + added 5-step `Workspace workflow guide` strip | `zip_upload`: `9661 ms` (HTTP `201`); `03_zip_import_bug_fixed.webm` |
| **Animated System Map (`Start Flow`)** | Graph render + `Start Flow` -> `#1/#2` step pills + dual incoming/outgoing animated wires + `Pause` + `Step forward` + `Stop` (Desktop & Mobile) | `FIXED_AND_RETESTED` | BFS `reachDepth` entrypoint ranking, `#1/#2` step badges, dual animated edges, and plain-English flow story bar (`Architecture Walkthrough — Static Analysis`) | `system_map_render`: `4385 ms`; `04_system_map_animation.webm` |
| **Code Explorer** | File tree + syntax highlighting + security finding badge cross-link (`Security & Quality` / `System Map` / `AI Insights`) | `PASS` | Added security-issue badge jump directly to `Security & Quality` when viewing flagged files | `Code Explorer: PASS`; `05_code_explorer.webm` |
| **AI Insights (Local Ollama)** | Real codebase Q&A (`"Where does list_items get data from and what does get_items return?"`) via `qwen2.5-coder:1.5b-instruct` | `FIXED_AND_RETESTED` | Updated `_validated_answer()` to strip inner quoted code sub-blocks after verifying citations against `citation_targets` + added 1 strict retry | `provenance: LIVE_OLLAMA`, `simulated: false`, `model: qwen2.5-coder:1.5b-instruct`, `model_latency_ms: 3206`, `ollama_ai_review_e2e: 6548 ms`, `citations: 4`; `06_real_ollama_ai_insights.webm` |
| **Security & Quality** | 1-click `Run Security Scan`, `Scanner Coverage` strip, severity/status filters, `Guided fix plan` structured evidence panel (`tests_ran: false`, Diff + Prompt) | `FIXED_AND_RETESTED` | Added `mode="inspection"` fast run path in `runs.py` (cut scan setup latency from ~49.4s to instant creation), `runSecurityInspection()` in `workspace.tsx`, visual Fix Evidence panel replacing raw JSON, and safe `/fix-prompt` fallback when Cloudflare edge blocks `/guided-fix` | `security_scan_e2e`: `21532 ms` (HTTP `202` + real scanners: `builtin-sast`, `gitleaks`, `semgrep`, `osv-scanner` `ran`, `trivy` `not_run`); `07_security_and_repair.webm` |
| **AI Repair Pack** | Empty-state scan trigger, `Select all` / `Critical & High` / `Open only` toolbar, `Generate Repair Plans`, `Mark resolved`, JSON & Markdown exports | `FIXED_AND_RETESTED` | Auto-preselects findings linked from `Security & Quality`, preserves `tests_ran: false` honesty, surfaces rescan deltas, and adds `.md` export alongside `.json` | Verified live (`plan(s) verified`); `07_security_and_repair.webm` |
| **Merge Guard & Reports / Exports** | Merge Guard + 1-click scan unlock on Reports + SBOM + authenticated Blob exports | `PASS` | Replaced passive `Start a build run` badge on `ReportsView` with 1-click `Run Scan & Unlock Exports` (`HTML Report`, `JSON Report`, `SARIF`, `Proof Bundle ZIP`) | `sbom: 200`, `HTML Report` verified desktop + mobile; `08_merge_guard_and_reports.webm` |
| **Operations Views** | `Project Overview`, `Runtime Traces`, `Integrations`, `Audit & Settings` | `PASS` | Fixed `?` separator encoding typos in `WorkspaceViews.tsx`; all 4 screens render cleanly | Verified via `perf_metrics.json` (`10/10` operations `PASS`) |

---

## 2. Official `@playwright/test` Acceptance Run Summary

Configured in `playwright.config.ts` and `tests/e2e/acceptance.spec.ts` (Chromium Desktop `1280x840` + Mobile Pixel 7 `390x844`):

- **Command:** `npx playwright test` (`REPORX_E2E_BASE_URL=https://reporx.pages.dev`)
- **Result:** **4 passed / 0 failed (1.8m)** — 0 unexpected console errors or 5xx API responses
  1. `desktop-chromium` — Public landing, `/api/health`, docs SEO, `/legal/privacy/`, `0` overflow (`8.4s`)
  2. `desktop-chromium` — Live login, GitHub import (`pypa/sampleproject`), animated System Map walkthrough, 1-click `Security & Quality` scan, `AI Repair Pack`, and `Reports` exports (`46.5s`)
  3. `mobile-chromium` — Mobile landing, `/api/health`, docs SEO, `/legal/privacy/`, `0` overflow (`5.1s`)
  4. `mobile-chromium` — Mobile live login, GitHub import, animated System Map walkthrough, mobile drawer navigation -> `Security & Quality` scan -> `AI Repair Pack` -> `Reports` (`44.4s`)
- **Generated Local Artifacts (gitignored under `artifacts/`):**
  - `artifacts/playwright-report/index.html` & `artifacts/playwright-report/results.json`
  - `artifacts/live-acceptance/perf_metrics.json`, `acceptance_07_10.json`, and flow videos `01`–`10` (`.webm`)
  - Playwright per-test `.webm` recordings in `artifacts/playwright-test-results/`

---

## 3. Known Constraints & Honest Disclosures

1. **Hybrid Hosting Dependency:** While static pages load globally from Cloudflare Pages, live `/api/*` requests depend on the local FastAPI backend + Cloudflare Quick Tunnel remaining active on the demo machine.
2. **Trivy Scanner Status:** `trivy` is not installed on the local Windows host and is explicitly reported as `not_run` in Security & Quality telemetry.
3. **Repair Pack Execution Policy:** `apply_guided_fix_to_copy()` patches only an isolated temporary copy and reports `tests_ran=false`; arbitrary repository test execution remains disabled for safety.
4. **Edge Proxy Allowlist:** `functions/api/[[path]].js` intentionally restricts mutation routes (`/guided-fix`, `/tamper`) on the public edge proxy; when triggered on hosted Pages, the UI falls back cleanly to server-generated `/fix-prompt` guidance and surfaces an explicit notice.
5. **Post-Demo Security Action:** Rotate the Supabase PostgreSQL password in `reporx-prod` and re-enable strict email confirmation gating if desired for broader public onboarding after the college presentation.
