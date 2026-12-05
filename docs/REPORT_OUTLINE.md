# BCO 519A Report Outline — RepoRx

1. Abstract
2. Problem Statement
   - AI-generated apps are messy, unverified and unsafe by default.
   - No visible workflow, proof or replay for non-expert builders.
3. Objectives
   - Prompt/repo to structured spec.
   - Live build workflow graph.
   - Sandbox + proof gate + audit chain.
4. Literature Review
   - Prompt-to-app tools (Bolt, v0, Lovable, Replit Agent, Antigravity-style IDEs).
   - Workflow engines (Temporal, LangGraph, n8n).
   - Security (OWASP LLM Top-10, MCP tool auth, WASM/WASI sandboxing).
5. System Analysis
   - Actors: Builder, Viewer, Admin.
   - Inputs: prompt, GitHub repo, folder/zip.
   - Outputs: spec, DAG, preview, proof bundle, audit replay.
6. Architecture
   - Frontend: Next.js + React Flow.
   - Backend: FastAPI + Redis queue.
   - Data: Postgres/Supabase + RLS.
   - AI: Gemini + Groq + OpenRouter.
7. SDLC Model
   - Hybrid Waterfall (report gates) + Agile sprints (implementation).
8. Module Description
   - Prompt Analyzer, Import Service, Workflow Engine, Sandbox Runner, Proof Gate, API Gateway, Audit/Replay, Cost Meter.
9. Database Design
   - users, tenants, projects, runs, run_events, api_keys, audit_chain.
   - RLS on tenant_id; append-only run_events.
10. API Design
    - POST /api/analyze
    - POST /api/audit/demo
    - GET /api/apis
    - GET /api/health
11. Security
    - OIDC, RBAC, RLS, short-lived GitHub tokens, server-side secrets, egress allowlist, log redaction, idempotency, hash chain.
12. Testing
    - Unit: spec builder, graph builder, hash chain.
    - Integration: analyze -> graph -> run -> proof.
    - Red-team: malicious README, secret leak, duplicate build, tenant leak.
13. Results and Metrics
    - Readiness score, proof pass rate, duplicate builds = 0, cross-tenant rows = 0, secrets in logs = 0, replay match = 100%.
14. Conclusion
15. Future Scope
    - Multi-region deploy, full K8s, production org policies, billing, more app templates.
16. References
