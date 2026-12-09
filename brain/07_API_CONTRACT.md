# 07 — API Contract

Status: 🟢 ACTIVE. Full shapes in `docs/MASTER_PROMPT.md` Section 5. This file is the index and the rules.

Base: `/api`. Auth: `Authorization: Bearer <supabase_jwt>` in production, or a local demo token from `POST /auth/demo-token` when `DEMO_MODE` is on. The JWT identifies the user; tenant and role are resolved from `memberships` (D-025), never trusted from claims.

## 1. Groups

| Group | Endpoints |
|-------|-----------|
| Auth | `POST /auth/demo-token`, `GET /auth/me` |
| Meta | `GET /health`, `GET /meta/config`, `GET /meta/edge` |
| Providers | `GET /providers`, `POST /providers/{name}/key`, `DELETE /providers/{name}/key`, `POST /providers/{name}/test`, `GET /providers/usage` |
| Mesh | `GET /apis`, `POST /apis/{name}/test`, `POST /apis/{name}/kill`, `POST /apis/{name}/restore` |
| Projects | `GET/POST /projects`, `GET/PATCH/DELETE /projects/{id}` |
| Imports | `POST /projects/{id}/imports/github`, `POST /projects/{id}/imports/upload`, `GET /projects/{id}/imports`, `GET /projects/{id}/imports/diff`, `GET /imports/{id}/tree`, `GET /imports/{id}/file` |
| Intelligence | `GET /projects/{id}/intelligence`, `GET /projects/{id}/sbom`, `POST /projects/{id}/ai-review`, `GET /runs/{id}/report` |
| Spec | `POST /spec/clarify`, `POST /spec/generate`, `GET/PATCH /spec/{project_id}`, `GET/POST /spec/{project_id}/constitution`, `POST /spec/{project_id}/export`, `GET /spec/{project_id}/checks` |
| Runs | `POST /runs`, `GET /runs`, `GET /runs/{id}`, `GET /runs/{id}/events`, `GET /runs/{id}/nodes`, `GET /runs/{id}/nodes/{node_id}`, `POST /runs/{id}/actions`, `GET /runs/{id}/log`, `GET /runs/{id}/trace` |
| Security | `POST /runs/{id}/security/scan`, `GET /runs/{id}/security/findings`, `GET /security/findings/{id}`, `POST /security/findings/{id}/fix-prompt`, `POST /security/deps/check`, `POST /security/rls-test`, `GET/PATCH /security/policy`, `GET /security/isolation-check` |
| Proof | `POST/GET /runs/{id}/proof`, `GET /runs/{id}/bundle`, `POST /bundles/verify` |
| Audit | `GET /runs/{id}/audit`, `POST /runs/{id}/audit/verify`, `POST /runs/{id}/audit/tamper`, `POST /runs/{id}/fork` |
| Tenant | `GET /tenants/current`, `GET/POST /tenants/current/members`, `GET /admin/tenants` |

Provider `status` ∈ `live | configured | mock | down | unconfigured`. `configured` means an operator set the endpoint but no probe has verified it; `mock` is a simulated demo provider; `unconfigured` means no key or endpoint. A local Ollama endpoint is real even in demo mode and is never labelled `simulated`.

`POST /projects/{id}/ai-review` body `{ question, provider_mode? }`. Response adds `simulated`, `provider`, `model`, `context_files`, `citations[{file,line,end_line,reason}]`, and `retrieval{mode,chunks_scanned,chunks_used,files_used}`. Citations are produced by deterministic retrieval over the imported snapshot, not by the model, so they stay truthful when the LLM is unavailable (`simulated=true`, `provider="template"`). Symbol mentions from the intelligence index are pinned to their declaration line first; remaining citations are BM25-ranked `path:line` chunks.

`GET /projects/{id}/imports/diff?base_id=&head_id=` diffs two snapshots of one project. Omit both ids to compare the two most recent imports. Each file is `added | removed | modified | unchanged` by path + `sha256` from `imports.meta`; only metadata is read, so a diff never returns file contents. Response: `{ base, head, summary{added,removed,modified,unchanged}, bytes_delta, files[{path,status,base_size,head_size,base_sha256,head_sha256}], truncated }`.

## 2. Error format

```json
{ "error": { "code": "RUN_NOT_FOUND", "message": "This run does not exist or you cannot access it.", "request_id": "req_..." } }
```

Codes: `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `RATE_LIMITED`, `IMPORT_REJECTED`, `SCANNER_UNAVAILABLE`, `SANDBOX_UNAVAILABLE`, `PROVIDER_DOWN`, `INTERNAL`.

HTTP mapping: 401, 403, 404, 422, 409, 429, 400, 503, 503, 502, 500.

## 3. SSE

`GET /runs/{id}/events?after_seq=N`

Events: `node`, `log`, `finding`, `approval`, `run`. Heartbeat comment every 15s. On reconnect, replay from `after_seq`, no duplicates. Close on terminal status.

## 4. Actions

`POST /runs/{id}/actions` body `{ action, node_id?, reason? }` where action ∈ `pause | resume | cancel | approve | reject | retry | fork`.

Idempotency: repeated action on the same terminal state returns 409 with current run.

## 5. Versioning and limits

- API is unversioned for the demo, breaking changes go through `17_DECISIONS.md`.
- Rate limits: 60 req/min per authenticated identity (token), 10 runs/hour per tenant, 5 imports/hour per tenant. Health/meta/docs are exempt; 429 responses carry `Retry-After`.
- Payload cap: 1MB JSON, 25MB multipart (413 before the handler).
- Turnstile: import writes may require `X-Turnstile-Token`; only enforced when `TURNSTILE_SECRET` is configured (demo bypass is labelled).
- All timestamps ISO-8601 UTC.

## 6. Contract change process

1. Edit this file and `docs/MASTER_PROMPT.md` Section 5 together.
2. Update Pydantic schema and frontend `lib/types.ts`.
3. Log in `17_DECISIONS.md`.
4. Never ship a frontend call that is not in this file.
