# RepoRx — Final QA & Release Report

**Release Branch:** `phase0-stabilization`  
**Public Frontend:** `https://reporx.pages.dev`  
**Runtime Mode Tested:** Hybrid Public Demo (`reporx.pages.dev` -> Cloudflare Pages `/api/*` Origin-Locked Edge Proxy -> Cloudflare Quick Tunnel -> Local FastAPI `v0.15.1` (`DEMO_MODE=false`) -> Local Ollama `qwen2.5-coder:1.5b-instruct` -> Supabase `reporx-prod` PostgreSQL 17.12 Pooler `:6543`)

---

## 1. End-to-End Verification Matrix (Real Backend + Real Browser)

All checks below executed against `https://reporx.pages.dev` with **zero mocked backend/Supabase API responses** in the acceptance suites.

| Feature | Actual Live Test | Result | Root Cause Found / Action Taken | Verified Latency / Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **Landing & Public Navigation** | Desktop (`1280x840`) & Mobile (`390x844`) load + horizontal overflow check + `/api/health` | `PASS` | Verified `0` horizontal overflow desktop/mobile; `demo_mode: false`, `database: ok` | `homepage_load`: `492 ms` (`176 ms` in Playwright `homeMs`), `healthMs`: `792 ms` desktop / `1063 ms` mobile; `01_landing_signup_login.webm` |
| **Documentation & SEO** | All 42 doc routes checked in browser + metadata title/description assertions on core docs | `PASS` | Dynamic `app/docs/[slug]/page.tsx` lacked route-specific metadata & limits/depth/diff wording was out of sync -> added `generateMetadata`, aligned `MAX_FILES = 2500` / `MAX_ZIP_BYTES = 25 MB`, parser-depth honesty, and snapshot vs. scan comparison docs | `42/42` HTTP 200, `0` mobile overflow; `09_docs_and_mobile.webm` |
| **Legal & Privacy** | Navigated to `/legal/privacy/` + subprocessor disclosure | `PASS` | Preserved honest deployment/owner notes and configuration disclaimers | Verified in `tests/e2e/acceptance.spec.ts` |
| **Supabase Auth & Tenancy** | Email signup -> `/app/` boot -> refresh persistence -> cross-tenant project access (`404`) -> cleanup | `PASS` | Live signup & login confirmed via Supabase `reporx-prod` JWKS verification (`appBootMs`: `382 ms` unauth prompt) | `signup_to_workspace`: `5190 ms`, `loginMs`: `3261 ms` desktop / `3451 ms` mobile; `cross_tenant_status`: `404`; `10_complete_user_journey.webm` |
| **GitHub Repository Import** | Live import of public `https://github.com/pypa/sampleproject` on Desktop & Mobile | `PASS` | Verified HTTP `201` on `/imports/github`, full 7-stage pipeline completion, and node rendering | `ghMs`: `8815 ms` desktop / `8572 ms` mobile; `02_multiple_projects_import.webm` |
| **ZIP Archive Import & Recovery** | Multi-file ZIP upload (`app/main.py`, `app/service.py`, `app/models.py`, `app/utils.py`, `frontend/App.tsx`) | `FIXED_AND_RETESTED` | Investigated `Project not found` / `0/7` bug: `ProjectsView` / `workspace.tsx` could submit a stale cached `activeProjectId` -> hardened auto-recovery creating a valid project when needed + added 5-step `Workspace workflow guide` strip | `zip_upload`: `8634 ms` (HTTP `201`); `03_zip_import_bug_fixed.webm` |
| **Animated System Map (`Start Flow`)** | Graph render + `Start Flow` -> `#1/#2` node step pills + dual incoming/outgoing animated wires + `Pause` + `Step forward` + `Stop` (Desktop & Mobile) | `FIXED_AND_RETESTED` | Added BFS `reachDepth` cross-layer entrypoint selection, numbered step badges (`SystemNode.tsx`), incoming (`var(--accent)`) + outgoing (`var(--info)`) animated wire pulses (`SystemEdge.tsx`), and plain-English narration (`SystemMapView.tsx`), honestly labeled `Architecture Walkthrough — Static Analysis` | `system_map_render`: `4391 ms`; `04_system_map_animation.webm` (`3,668,360 B`) |
| **Code Explorer** | Sidebar navigation + file view & line references | `PASS` | Navigated cleanly after ZIP import and renders indexed source files | `Code Explorer: PASS`; `05_code_explorer.webm` |
| **AI Insights (Local Ollama)** | Real codebase Q&A (`"Where does list_items get data from and what does get_items return?"`) via `qwen2.5-coder:1.5b-instruct` | `FIXED_AND_RETESTED` | `_validated_answer()` in `backend/app/services/ai_review.py` rejected valid 1.5B model answers containing quoted code fences (` ```plaintext...``` `) -> stripped inner code sub-blocks after verifying citations against `citation_targets`, plus added 1 strict-format retry | `provenance: LIVE_OLLAMA`, `simulated: false`, `model: qwen2.5-coder:1.5b-instruct`, `model_latency_ms: 2202`, `ollama_ai_review_e2e: 5586 ms`, `citations: 4`; `06_real_ollama_ai_insights.webm` |
| **Security & Scanners** | Security & Quality screen + live build scan execution | `PASS` | Real local scanner orchestration executed and reported per-tool statuses honestly | `6` scanner records: `builtin-sast:ran`, `gitleaks-import:ran`, `gitleaks:ran`, `semgrep:ran`, `osv-scanner:ran`, `trivy:not_run`; `07_security_and_repair.webm` |
| **AI Repair Pack** | Screen load + guided-fix / fix-prompt flow + proxy restriction awareness | `PASS` | Preserved `tests_ran=false` honesty (no untrusted code execution) and Cloudflare Pages block on `/guided-fix` mutation route (`fix-prompt` + isolated diff preview only where permitted) | Verified cleanly in live run (`AI Repair Pack: PASS`); `07_security_and_repair.webm` |
| **Merge Guard & Reports / Exports** | Merge Guard screen + SBOM + authenticated Blob exports | `PASS` | Verified `sbom: 200` and authenticated downloads (`HTML Report`, `JSON Report`, `SARIF`) | `08_merge_guard_and_reports.webm` |
| **Operations Views** | `Project Overview`, `Runtime Traces`, `Integrations`, `Audit & Settings` | `PASS` | Fixed minor `?` encoding separators in `WorkspaceViews.tsx`; all 4 screens load cleanly | Verified via `perf_metrics.json` (`10/10` operations `PASS`) |

---

## 2. Official `@playwright/test` Acceptance Run Summary

Configured in `playwright.config.ts` and `tests/e2e/acceptance.spec.ts` (Chromium Desktop `1280x840` + Mobile Pixel 7 `390x844`):

- **Command:** `npx playwright test` (`REPORX_E2E_BASE_URL=https://reporx.pages.dev`)
- **Result:** **4 passed / 0 failed (55.3s)** — 0 unexpected console errors or 5xx API responses
  1. `desktop-chromium` — Public landing, `/api/health`, docs SEO, `/legal/privacy/`, `0` overflow (`7.56s`: `healthMs=792`, `homeMs=176`, `appBootMs=382`)
  2. `desktop-chromium` — Live login, GitHub import (`pypa/sampleproject`), animated System Map walkthrough (`18.97s`: `loginMs=3261`, `ghMs=8815`)
  3. `mobile-chromium` — Mobile landing, `/api/health`, docs SEO, `/legal/privacy/`, `0` overflow (`9.21s`: `healthMs=1063`, `homeMs=1155`, `appBootMs=3534`)
  4. `mobile-chromium` — Mobile live login, GitHub import, animated System Map walkthrough (`18.49s`: `loginMs=3451`, `ghMs=8572`)
- **Generated Local Artifacts (gitignored under `artifacts/`):**
  - `artifacts/playwright-report/index.html` & `artifacts/playwright-report/results.json`
  - `artifacts/live-acceptance/perf_metrics.json`, `acceptance_07_10.json`, and flow videos `01`–`10` (`.webm`)
  - Playwright per-test `.webm` recordings in `artifacts/playwright-test-results/`

---

## 3. Known Constraints & Honest Disclosures

1. **Hybrid Hosting Dependency:** While static pages load globally from Cloudflare Pages, live `/api/*` requests depend on the local FastAPI backend + Cloudflare Quick Tunnel remaining active on the demo machine.
2. **Trivy Scanner Status:** `trivy` is not installed on the local Windows host and is explicitly reported as `not_run` in Security & Quality telemetry.
3. **Repair Pack Execution Policy:** `apply_guided_fix_to_copy()` patches only an isolated temporary copy and reports `tests_ran=false`; arbitrary repository test execution remains disabled for safety.
4. **Edge Proxy Allowlist:** `functions/api/[[path]].js` intentionally restricts mutation routes (`/guided-fix`, `/tamper`) on the public edge proxy.
5. **Post-Demo Security Action:** Rotate the Supabase PostgreSQL password in `reporx-prod` and re-enable strict email confirmation gating if desired for broader public onboarding after the college presentation.
