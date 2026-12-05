# 04 — Data Model

Status: 🟢 ACTIVE. Every table with `tenant_id` has RLS enabled.

## 1. Tenancy

| Table | Key fields |
|-------|-----------|
| `tenants` | id, name, plan, created_at |
| `profiles` | id (= auth.users.id), email, display_name |
| `memberships` | tenant_id, user_id, role (owner/editor/viewer) |

## 2. Work

| Table | Key fields |
|-------|-----------|
| `projects` | id, tenant_id, name, template, stack jsonb, deadline, team_size, created_by |
| `imports` | id, tenant_id, project_id, kind, source, ref, file_count, total_bytes, languages, secret_findings, taint_findings, status, meta |
| `spec_documents` | id, tenant_id, project_id, version, requirements_md, design_md, tasks_md, entities, screens, api_map, risks, open_questions, readiness |
| `constitution_rules` | id, tenant_id, project_id, rule, category, active |

## 3. Runs

| Table | Key fields |
|-------|-----------|
| `runs` | id, tenant_id, project_id, brief, constraints, status, mode, readiness, proof_score, cursor, tokens, ms, cost_usd, parent_run_id, started_at, finished_at |
| `run_nodes` | id, tenant_id, run_id, key, label, kind, status, detail, output, evidence jsonb, tokens, ms, cost_usd, approval_required, findings_count, seq, unique(run_id,key) |
| `run_events` | id bigserial, tenant_id, run_id, seq, type, node_key, payload, ts, unique(run_id,seq) |
| `approvals` | id, tenant_id, run_id, node_key, reason, status, decided_by, decided_at |

## 4. Evidence

| Table | Key fields |
|-------|-----------|
| `audit_events` | id bigserial, tenant_id, run_id, seq, type, payload, prev_hash, hash, ts, unique(run_id,seq) |
| `proof_reports` | id, tenant_id, run_id, score, checks jsonb, signature, key_id, generated_at |
| `bundles` | id, tenant_id, run_id, storage_path, sha256, size_bytes, created_at |
| `traces` | id, tenant_id, run_id, trace_id, span_id, parent_span_id, node_key, service, operation, duration_ms, status, attributes, started_at |

## 5. Security and providers

| Table | Key fields |
|-------|-----------|
| `security_findings` | id, tenant_id, run_id, node_key, scanner, severity, rule, file, line, snippet, message, fix_prompt, status |
| `scans` | id, tenant_id, run_id, scope, status, high, medium, low, duration_ms |
| `dependency_verdicts` | id, tenant_id, run_id, ecosystem, name, declared_version, exists, age_days, downloads, publisher, typosquat_score, verdict |
| `provider_keys` | id, tenant_id, provider, key_ciphertext, key_last4, label, status, unique(tenant_id,provider) |
| `llm_usage` | id bigserial, tenant_id, run_id, provider, model, tokens_in, tokens_out, cost_usd, latency_ms, ok |
| `api_slots` | id, tenant_id, name, purpose, status, key_ref, fallback, quota_used, quota_limit, latency_ms, unique(tenant_id,name) |
| `api_calls` | id bigserial, tenant_id, slot_name, ok, status_code, latency_ms, tokens, redacted_error |

## 6. Relationships

```
tenant 1—N membership N—1 profile
tenant 1—N project 1—N import
project 1—N spec_document
project 1—N run 1—N run_node
run 1—N run_event
run 1—N audit_event
run 1—N security_finding
run 1—N proof_report
run 1—N bundle
run 1—N trace
```

## 7. RLS pattern

Implemented in `backend/alembic/versions/0002_rls.py`. The tenant is read from a
session setting, not `auth.jwt()`, so the policies run on plain Postgres and CI
as well as Supabase. The API sets it per request:

```sql
select set_config('app.tenant_id', $1, true);   -- true = transaction-local
select set_config('app.user_id', $1, true);

alter table runs enable row level security;
alter table runs force row level security;

create policy tenant_isolation on runs
  using (tenant_id = app.current_tenant_id())
  with check (tenant_id = app.current_tenant_id());
```

Rules:
- 20 tables carry `tenant_id` and get the same policy; `tenants` and `profiles` get self-scoped policies (22 tables total).
- `memberships` also allows `user_id = app.current_user_id()` so a user can list their workspaces before choosing one.
- The worker uses the service role but always filters by the claimed run's tenant.
- The two-tenant test runs as a non-superuser role (`reporx_app`) via `SET ROLE`, so a superuser cannot hide a broken policy.
- `provider_keys.key_ciphertext` is AES-GCM encrypted; `key_last4` is the only readable part.
- `snippets` in findings and bundles are redacted before storage.

## 8. Indexes

`runs(tenant_id, created_at desc)`, `run_nodes(run_id, seq)`, `run_events(run_id, seq)`, `audit_events(run_id, seq)`, `security_findings(run_id, severity)`, `llm_usage(tenant_id, created_at)`.

## 9. Retention

Demo data is synthetic. Bundles expire after 30 days. Provider keys deleted on revoke. No PII beyond auth email.
