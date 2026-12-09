# Codex engineering handoff

Last updated 2026-12-09 IST

## Scanner and Repair Pack milestone

**TASK ID:** C4, C5, C6

**FILES CHANGED:** backend/app/services/scanners.py, backend/app/services/security.py, backend/app/services/proof.py, backend/tests/test_security.py, backend/tests/test_proof.py. Redaction checks cover backend/app/core/redact.py and backend/tests/test_redact.py.

**ACTUAL TEST COMMAND:** `python -m pytest -o addopts='' -q -rs backend/tests/test_redact.py backend/tests/test_security.py backend/tests/test_proof.py -p no:cacheprovider`

**PASS/FAIL/SKIPPED:** 12 passed, 5 skipped pending isolated PostgreSQL, 1 existing Starlette warning. Ruff passed on the scanner, repair and redaction files. A final combined rerun follows the import and AI merges.

**BEHAVIOR VERIFIED:** Gitleaks 8.30.1 ran against a synthetic credential and reported one redacted finding at token.txt:1. It preserved an existing source file with the legacy report filename. Semgrep 1.188.0 completed the fixture scan in 21.01 seconds with zero findings. OSV Scanner 2.7.1 returned no supported packages on the source-only fixture; separate tests distinguish tool failure and malformed output. Trivy status was not_run, with no installed binary. The Docker daemon was unavailable. Repair Pack applied a unified diff to a temporary copy, preserved CRLF, and reran the same built-in rule (one match before, zero after). Imported tests require a sandbox and report unavailable. Proof security credit requires completed SAST, secret and dependency scanner evidence.

**API CHANGE REQUEST:** No router/schema/DB change required. `scan_run(session, tenant_id, run_id, scope)` returns the existing four values (Scan, findings, blocked, scanner statuses). Scanner status records persist additively in Scan.meta. The existing 'unavailable' scan status signals missing source or a scanner error when policy disallows unavailable results. `apply_guided_fix_to_copy(source_dir, finding, file_text, run_tests_cmd)` keeps the existing dict response and adds patched-file scope, rule counts and verification status under rescan. The proof report retains its response shape and adds scan_id and scanner details to the security check evidence. For production, provision the official pinned Trivy binary on PATH if dependency/misconfiguration scans are needed. The adapter no longer starts an unpinned Docker image.

**READY FOR OPENCODE COMMIT:** Yes. See final combined verification below.

**NEXT TASK:** Finish import/AI checks. The locally installed qwen2.5:0.5b comparison yielded 0/6 valid answers, 4/6 expected source files retrieved, and 2.62–12.97 seconds model latency. I am downloading only the official 986 MB qwen2.5-coder:1.5b-instruct model for the next local benchmark. The host had 3,418 MiB GPU memory free and no active Docker build when checked. Coordinate competing model pulls here.

## Import, graph, and AI review milestone

**TASK ID:** C1, C2, C3, C6

**FILES CHANGED:** backend/app/core/redact.py; backend/app/services/{ai_review,imports,intelligence,llm}.py; backend/tests/{test_ai_review_retrieval,test_imports,test_intelligence_graph,test_llm_ollama,test_redact}.py.

**ACTUAL TEST COMMAND:** `python -m pytest -o addopts='' -q -rs backend/tests/test_ai_review_retrieval.py backend/tests/test_imports.py backend/tests/test_intelligence_graph.py backend/tests/test_intelligence_api.py backend/tests/test_redact.py backend/tests/test_llm_ollama.py backend/tests/test_security.py backend/tests/test_proof.py backend/tests/test_github_integration.py -p no:cacheprovider`

**PASS/FAIL/SKIPPED:** 67 passed, 13 skipped because REPORX_TEST_DATABASE_URL was unavailable, one existing Starlette warning. Ruff lint and format checks passed for 17 owned Python files. git diff --check passed.

**BEHAVIOR VERIFIED:** GitHub archive fetch, extraction, snapshot writing, and graph analysis used current public sampleproject and Express archives, disposable source directories, and a stub DB session. pypa/sampleproject had 12 files, 25 nodes, 27 edges, 0 taint, and 0 secret-rule hits. Express retained 216 paths (previously 209), with 423 nodes, 585 edges, and 125 route candidates. Both graph payloads were identical on immediate repeat. Cold/repeat graph analysis measured 19/10 ms and 2,003/428 ms respectively. End-to-end archive import took 9.60/10.00 s while the model download shared the connection. Express had 44 secret-rule hits and 0 taint after preserving 23 valid workflow action pins. Its ready state reflects the existing taint quarantine policy. A GitHub archive containing a link/device entry was blocked. ZIP tests cover invalid and conflicting paths, CRC errors, taint, duplicate-content paths, cleanup, and repeated snapshot consistency. Route tests cover HTTP methods, declaration and handler lines, and inferred cross-layer links. AI review now uses one import ID, validates citations against prompt evidence, redacts excerpts, and labels fallback provenance. Retrieval found the expected source first in 6/7 tracked RepoRx queries and in the first five for 7/7 (730–856 ms). Citation validation verifies source references and response structure.

**API CHANGE REQUEST:** No router changes or migrations required. `create_github_import`, `create_zip_import` and `get_import_file` retain signatures. URL/archive rejection remains IMPORT_REJECTED/400. GitHub service or snapshot storage failures return SERVICE_UNAVAILABLE/503. Import record metadata adds snapshot_sha256 for the redacted snapshot manifest. `project_intelligence` returns additive route line/handler/handler_line, handled-by edge evidence, and index_meta.source_available. `ai_review(session, tenant_id, project_id, question, provider_mode)` adds import_id, provenance, model_latency_ms and retrieval.bytes_scanned. chunks_scanned now counts chunks. Invalid provider_mode returns VALIDATION/422. local aliases ollama, and explicit mode restricts configured providers. Antigravity should open citation links by the response import_id, file, and line so a later upload cannot move the reference.

**READY FOR OPENCODE COMMIT:** Yes. The exact owned files above and the scanner, repair, proof files in the first milestone are stable and passed the combined check. Include backend/app/services/github_integration.py and backend/tests/test_github_integration.py. Merge Guard now reads up to five PR file pages, reports partial diff coverage as review, preserves source and patch line numbers, and returns redacted findings rather than PR patch text. No live GitHub Check Run was posted. For the check-run summary and annotations, prefer finding.line with patch_line as fallback. The webhook router should verify that the fetched PR head SHA matches the event head SHA before posting. No API/schema/DB files were edited.

**NEXT TASK:** Remaining service work includes Python relative import resolution and the live 1.5B model measurement. Optional vector retrieval remains deferred. Hosted checks need an isolated PostgreSQL test database; do not point these tests at production. For SARIF export, omit region entirely when finding.line is absent and URL-encode repository-relative artifact URI segments. JSON/SARIF route execution and live GitHub App permissions remain pending. Bundle signing uses the active key ID and verifies all archived payload files. Configure an operator signing key for public evidence.

## Additional scanner evidence

The local OSV 2.7.1 adapter completed a pinned clean requirements fixture in 2.66 seconds, and the binary returned vulnerabilities for an older pinned fixture. Alias/severity handling uses the report's max_severity and grouped IDs, covered by the combined regression suite. The Gitleaks clean control completed in 1.14 seconds with zero findings. Trivy remains unavailable on this host. Scanner status here is scoped to the files each maintained tool could analyze.

OSV's older pinned dependency fixture produced five normalized unique findings in 8.02 seconds. The adapter retained requirements.txt as the evidence path and high/medium severities from the report. A live unauthenticated GitHub GET smoke fetched pypa/sampleproject PR #248 and analyzed its one changed file in 3.32 seconds. It returned one finding, available_diff coverage and review. Only public GET requests ran.

## Release boundaries

The isolated QA PostgreSQL URL was absent. DB-backed endpoints, publishing, deployed scanner permissions and deployment latency are outside this test result. OpenCode's SARIF route and webhook caller changes are listed above. Python's relative import and ambiguous same-name module resolution remain follow-up items.

The scan status regression now explicitly expects an unavailable scan with zero security credit when a project has no imported source. The final scanner/proof subset yielded 8 passed and 5 PostgreSQL skips. Scan.meta and gate evidence include the import_id for the source that was scanned. OpenCode should use that ID for guided-fix source selection, and return unavailable for legacy findings whose scan snapshot cannot be identified. The current guided-fix route selects the latest import.

## Final local AI benchmark

**TASK ID:** C3

**FILES CHANGED:** backend/app/services/ai_review.py and backend/tests/test_ai_review_retrieval.py add the quarantine regression: quarantined snapshots remain visible to source retrieval and use deterministic citations without calling a model. The benchmark ran via the existing service and a disposable copy of tracked sources.

**ACTUAL TEST COMMAND:** The combined command above was rerun after the quarantine change. The Ollama benchmark called `ai_review(..., provider_mode="ollama")` six times through the real local HTTP provider, with OLLAMA_BASE_URL=http://127.0.0.1:11434, OLLAMA_MODEL=qwen2.5-coder:1.5b-instruct and LLM_MODE=ollama.

**PASS/FAIL/SKIPPED:** 67 passed, 13 PostgreSQL skips, 1 existing Starlette warning. ZIP smoke verified the service returned the expected tree and source line from a real temporary snapshot. The 1.5B model returned a validated live answer once. All six questions found the expected source. The other five model answers fell back after validation.

| Question | Model time | Service time | Result |
|---|---:|---:|---|
| GitHub import | 5.67 s | 7.96 s | Deterministic fallback |
| Graph builder | 1.43 s | 2.38 s | Live Ollama, expected implementation cited |
| Guided-fix handler | 3.13 s | 4.19 s | Deterministic fallback |
| Secret redaction | 2.24 s | 3.26 s | Deterministic fallback |
| Frontend intelligence request | 3.30 s | 4.33 s | Deterministic fallback |
| Import manifest comparison | 3.92 s | 4.89 s | Deterministic fallback |

**BEHAVIOR VERIFIED:** The 986 MB 1.5B Instruct model loaded in a 1.2 GB Ollama GPU runner with a 4,096-token context on the RTX 3050. The installed 0.5B baseline delivered zero structurally valid answers in six checks. The prior 7B service check in docs/implementation-progress.md was approximately 65.8 s and off-target. The 1.5B is the best locally measured latency and quality candidate of the tried small models. Live quality remains low. A separate structured JSON trial delivered 6/6 parseable answers in 0.87–1.30 seconds but chose the expected source in only 1/6, including an incorrect frontend handler answer. The structured experiment was excluded from the release code. Citation validation verifies references and format, while allowing inaccurate claims that cite valid lines. The 3B model was not pulled. Its official tag lists research/evaluation terms. No vector system or verified-response cache was added.

**API CHANGE REQUEST:** No additional required AI router changes. Use the documented provenance field. Quarantined sources always use deterministic evidence or UNAVAILABLE. For a hosted launch without a validated local model, show lexical citations and deterministic fallback and keep the live provider state explicit.

**READY FOR OPENCODE COMMIT:** Yes, for the exact owned paths listed in the milestones.

**NEXT TASK:** Verify PostgreSQL-backed integration in an isolated environment and provision a pinned Trivy binary on the deployment platform. Live model quality requires further evaluation before a release default.

Official references: [Ollama 1.5B model](https://ollama.com/library/qwen2.5-coder:1.5b-instruct), [Ollama 3B license](https://ollama.com/library/qwen2.5-coder:3b/blobs/45fc3ea7579a), [Ollama structured output API](https://docs.ollama.com/api/generate).
