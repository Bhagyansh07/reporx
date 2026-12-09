# RepoRx Implementation Progress (living)

## 2026-12-08 (local execution session, phase0-stabilization)

### Preserved
- Did not reset/clean/overwrite WIP. Existing dirty UI redesign files left uncommitted.
- Existing stash preserved: stash@{0}: On phase0-stabilization: wip-ui-redesign-local.
- No secrets added. No merge to main.

### Verified baseline before changes
- Branch: phase0-stabilization @ 47336ef (same as origin/phase0-stabilization).
- Latest CI (green): GitHub Actions run 48099212169 for 47336ef.
- Local services running: FastAPI 127.0.0.1:8000, Next dev localhost:3000, Docker Postgres/Redis healthy.
- Real API evidence (previous session): RepoRx GitHub import produced iles=171, nodes=598, edges=1289; quarantined by safety scan (secret_findings=80, 	aint_findings=17) but intelligence graph existed.

### Root cause (System Map "zero nodes" symptom)
- Reproduced in fresh Playwright browser context: app bootstrapped a new demo client id / demo session, so no previously imported project was loaded; System Map correctly showed empty-state ("No imported repository mapped yet", 0 nodes).
- Confirmed map rendering works when a project with intelligence is loaded/imported in the same session: Playwright run after real import showed NODE_COUNT 295, EDGE_COUNT 382.

### P0 fixes implemented (this session)
- Auto-open System Map after successful import+analysis when graph nodes exist (components/ProjectsView.tsx).
- Analysis progress now distinguishes "indexed but no graph nodes" vs "map ready" (no fake success) (components/workspace/AnalysisProgressView.tsx).
- AI Insights status honesty: separates provider-configured state from actual response; fallback is labeled "Fallback result (no live model call)" (components/workspace/AiInsightsView.tsx).

### Real browser verification (Playwright, local Chromium)
- Landing/login demo flow loaded.
- Import https://github.com/Bhagyansh07/reporx from UI completed; map auto-opened with nodes/edges (295/382 DOM nodes/edges).
- Node inspector showed evidence/confidence/file/line and "Open in Code Explorer"; navigation to Code Explorer worked.
- AI Insights returned fallback result with honest labels (no live provider configured).
- Refresh retained project visibility in same session; full token/project persistence remains incomplete.

### Checks run
- 
px tsc --noEmit PASS.
- python -m ruff check app tests scripts PASS.

### Remaining blockers / next tasks (prioritized)
1. Persist auth token + selected project/import across reloads (localStorage/session strategy) and/or stabilize demo identity; add browser E2E assertion.
2. Add committed Playwright E2E smoke test for import->map->node->code explorer->AI fallback.
3. Surface quarantine findings/reason details in UI (safe/redacted) and define blocked/read-only policy clearly.
4. Run DB-backed pytest suite (REPORX_TEST_DATABASE_URL) and fix any failures.
5. Improve graph quality (TS/React component extraction, unresolved-edge UI, performance for large graphs).
6. Implement real RAG/retrieval pipeline (pgvector/keyword hybrid), provider adapters, scanner adapters, Merge Guard, repair pack, runtime traces, deployment hardening per directive.
7. External credentials/infrastructure required for live verification: Supabase prod auth config, LLM keys/Ollama model, GitHub app/webhook test repo, Oracle/OCI resources, production domain/TLS/deploy target.

### Follow-up (same session)
- Added token + active project persistence (lib/workspace.tsx) using localStorage keys eporx.token and eporx.active_project_id; bootstrap restores session and project intelligence. Verified with Playwright: after reload same context, project remained selected and System Map rendered 295 nodes (rtifacts/jecrc-major-project-report/persist-01-map-before-reload.png, persist-02-after-reload.png, persist-03-map-after-reload.png).
- CI for commit 5e3e20d: GitHub Actions run 48122429698 success (frontend/backend/secret scan).

- Surfaced import quarantine/safety findings in Projects view (quarantined status, secret findings redacted count, taint finding count; no secret values shown). Verified by Playwright: RepoRx import shows quarantine badge/details and System Map still renders 295 nodes (rtifacts/jecrc-major-project-report/quarantine-01-map-after-import.png, quarantine-02-imports-list.png).

### Follow-up: reload auth fix, quarantine UX, state tests
- Fixed a reload-path auth bug: `/api/auth/me` bootstrap ran the profile/membership lookup before the per-request RLS context was set, so a saved token returned 500 once the API ran as the non-bypass database role. The principal dependency now sets `app.user_id`/`app.tenant_id` before `resolve_membership` (backend/app/api/deps.py). Regression test: `test_first_request_with_persisted_token_bootstraps_under_rls` (fails without the fix, passes with it).
- Analysis view now carries an explicit `quarantined` flag: badge shows "quarantined", and a banner explains that files were redacted before indexing and that map/scans/AI output are advisory until findings are reviewed (components/workspace/AnalysisProgressView.tsx, lib/workspace.tsx). The completion toast keeps the same warning after the map auto-opens.
- Added DB-backed API state tests: a project with no import returns `status="no_import"` with an empty, non-simulated graph and a clear limitation; a quarantined import still indexes (graph nodes present), reports `status="quarantined"` plus the quarantine limitation, and never echoes the raw secret in the intelligence payload (backend/tests/test_intelligence_api.py).
- Verified with local Playwright/Chromium: ZIP with a fake secret + prompt injection is quarantined; banner and advisory text render; toast persists on the System Map; 3 nodes render from the quarantined tree; the secret value never appears in the DOM. Screenshots: artifacts/jecrc-major-project-report/quarantine-banner.png, quarantine-map.png.
- Full local smoke still passes after the change: NODES=295, EDGES=382, Code Explorer ok, honest AI fallback, project persisted after reload.
- CI for 9489672: GitHub Actions run 48221572045 success (backend, frontend, secret scan, backend image scan).
- Improved JS/TS extraction: PascalCase symbols in `.tsx/.jsx` are typed as `component` (so the map layers them as frontend), JSX composition (`<Card />`) becomes a real call edge attributed to the enclosing component, and control-flow/builtin names no longer flood call edges. On the repo's own 54 UI files this yields 74 components and 578 JSX call edges (148 resolved call edges). Tests: backend/tests/test_intelligence_graph.py.

### Grounded AI retrieval with file:line citations
- Replaced the old "pick a few files by name and send the first 4000 chars" context builder with deterministic retrieval in backend/app/services/ai_review.py: imported text files are split into overlapping, line-addressed chunks; chunks are ranked with BM25 (tf saturation + length normalisation + path-match bonus); docs/config are down-weighted so code wins; at most two chunks per file (one per docs file) keep the context diverse.
- Symbol questions are pinned through the existing intelligence index first: a question naming `WorkspaceProvider` cites the declaration line from the graph, then lexical chunks fill the rest.
- `POST /projects/{id}/ai-review` now returns `citations[{file,line,end_line,reason}]` and `retrieval{mode,chunks_scanned,chunks_used,files_used}` in both live and template modes; the template answer lists `file:line` evidence so the UI's citation chips work without an LLM.
- Fixed a JS/TS line-number bug: `^\s*` in the symbol/import regexes consumed the newline before a declaration, so every JS symbol reported the preceding blank line. Now `^[ \t]*`; `WorkspaceProvider` is cited at line 190, not 189.
- Tests: backend/tests/test_ai_review_retrieval.py (tokenisation, chunk bounds, ranking, path matches, vendored/minified skips, symbol pinning, honest fallback) plus graph line assertions and a DB-backed ai-review citation check in tests/test_intelligence_api.py.
- Verified end-to-end in Chromium on the real GitHub import: AI Insights returned the honest template badge, a `lib/workspace.tsx:190` chip navigated to Code Explorer, and line 190 (`export function WorkspaceProvider(...)`) was highlighted. Screenshots: artifacts/jecrc-major-project-report/ai-citations.png, ai-citation-open.png.
- Added loopback tests for the local Ollama adapter (backend/tests/test_llm_ollama.py): an in-process HTTP server stands in for `/api/tags` + `/api/generate`. The test asserts a live result (`simulated=false`, provider/model/token counts), that the grounded prompt (including `file:line` context) is forwarded with the configured temperature and `stream=false`, and that an unreachable endpoint falls back to the template honestly. No API keys or external network involved.
- End-to-end multi-model check with a loopback Ollama stand-in: `POST /api/projects/{id}/ai-review` returned `simulated=false`, `provider=ollama`, `model=llama3.2:3b`, the model answer, and the same `lib/workspace.tsx:190` symbol citation. In Chromium the AI header read "Provider configured (ollama)", the result badge read "Live response", and no fallback text was shown. Screenshot: artifacts/jecrc-major-project-report/ai-live-ollama.png. The fake endpoint was stopped and the local API restored to template mode afterwards.

### Snapshot diff between imports
- Added `GET /projects/{id}/imports/diff?base_id=&head_id=` (backend/app/services/imports.py `diff_file_sets`/`diff_imports`, route in api/routes/imports.py, schemas in schemas/imports.py). It compares the path + sha256 manifests already stored in `imports.meta`, so it never reads file contents and cannot resurface a redacted secret.
- Classification is `added | removed | modified | unchanged`; `modified` requires a sha256 change (not just a size change). Default call diffs the two most recent imports; explicit ids must both belong to the same project/tenant. Partial ids, identical ids, and a project with fewer than two imports return 400 `VALIDATION`; a foreign/unknown id returns 404. The file list is capped at 2000 entries with an honest `truncated` flag.
- Tests: `test_diff_file_sets_classifies_sorts_and_caps` (pure) and `test_import_diff_tracks_added_removed_and_modified_files` (DB-backed, two ZIP uploads, default + explicit ids + error paths) in backend/tests/test_imports.py.
- Live check on the local API: two ZIP snapshots produced `{added:1, removed:1, modified:1, unchanged:1}` with `bytes_delta=12`, added/removed sizes null on the missing side, and 400s for partial/identical ids. The temporary project was deleted through `DELETE /projects/{id}` afterwards.

### CI + graph baseline (verified)
- CI run 48236406542 for `ecd9cad` (phase0-stabilization): **success** — Secret scan, Backend (ruff+pytest), Frontend (typecheck+build), Backend image scan all green. https://github.com/Bhagyansh07/reporx/actions/runs/48236406542

### Graph performance/quality (real RepoRx import, 171 files, quarantined import c6d821a3 / project ac49a1eb)
- Measured via local API (`GET /api/projects/{id}/intelligence`) against the running backend:
  - Full graph: **API 1153.6 ms**, **generation 795.65 ms**, **payload 597,706 bytes**, **601 nodes / 1292 edges**.
  - Filtered view (`node_kind=file,route,model&max_nodes=120`): **API 771.1 ms**, **payload 285,099 bytes**, **120 nodes / 171 edges** (`truncated=true`, totals reported).
- Graph stats now returned by API (`graph.stats`): duplicate_edges_removed=33, inferred_edges=451, unresolved_edges=387 (calls-maybe/unresolved targets), evidence_coverage 100% nodes/edges (0 missing). Node kinds: function 156, class 91, model 80, file 79, route 65, external-module 50, api-call 35, unresolved-symbol 29, component 8, directory 8. Edge kinds include calls-maybe 387, depends-on 272, declares 250, imports 110, defines-model/route 80/65, calls-api/resolves-to-route/frontend-to-backend 35/35/20. Confidence reported (node high 334/medium 188/low 79; edge low 686/high 374/medium 232).
- Determinism/safety: nodes/edges sorted deterministically; IDs stable for same snapshot; safety cap reported (5000 nodes / 12000 edges) instead of silent truncation; duplicate edge keys removed with count reported; filtered views are optional and do not hide the full graph.
- Tests added: `test_intelligence_graph_stats_are_deterministic_and_filterable` (DB-backed). Full DB-backed backend suite now **132 passed, 0 failed, 0 errors, 0 skipped** (REPORX_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/reporx_test). Without DB env, the same suite collects but many DB-gated tests skip (explains prior 137/39-style count vs DB-configured runs).

### Real local Ollama validation (not fake loopback)
- Local Ollama detected (`ollama` installed, model `qwen2.5:7b-instruct` present). Real adapter inference via `app.services.llm.complete()` with `OLLAMA_BASE_URL=http://127.0.0.1:11434`, `LLM_MODE=ollama`, `OLLAMA_MODEL=qwen2.5:7b-instruct`: `simulated=False provider=ollama model=qwen2.5:7b-instruct fallback=False latency_ms=19703 tokens_in=28 tokens_out=17` response `"A Python import is a statement used to include code from one module into another."` (real local model inference). This complements the earlier loopback adapter wiring test; no fake endpoint was used for this check.

### CI + real-Ollama evidence (verified)
- CI run 48243882648 for `8d07f34` (phase0-stabilization, graph stats/filtering): **success** — Secret scan, Backend (ruff+pytest), Frontend (typecheck+build), Backend image scan all green. https://github.com/Bhagyansh07/reporx/actions/runs/48243882648
- Real local Ollama (service-path, configured env): `ai_review()` with `OLLAMA_BASE_URL=http://127.0.0.1:11434`, `OLLAMA_MODEL=qwen2.5:7b-instruct`, `LLM_MODE=ollama`, `LLM_LIVE=true` returned `simulated=False provider=ollama model=qwen2.5:7b-instruct citations=6` (real inference, ~65.8s). The answer was grounded by retrieved citations but content quality was off-target for the specific question — recorded as a real-model quality issue to fix (prompt/answer shaping), not fake-provider evidence.
- Running backend `/api/projects/{id}/ai-review` with default local config returned honest template fallback (`simulated=True provider=template`) as expected when Ollama mode is not configured. Full Playwright E2E on the current local WIP UI was blocked by pre-existing uncommitted UI state (`No project selected`, import button disabled on `/app`); did not modify WIP UI files.
