import type { DocArticle } from './types';

export const DOCS_API_AND_OPS: DocArticle[] = [
  {
    slug: 'github-integration',
    category: 'Integrations',
    title: 'GitHub Integration',
    summary: 'Configuring GITHUB_TOKEN and GITHUB_WEBHOOK_SECRET for PR analysis, Check Runs, and Fix PR creation.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'capabilities', text: 'GitHub capabilities' },
      {
        type: 'ul',
        items: [
          'GET /api/integrations/github/status reports whether GITHUB_TOKEN and webhook verification are configured.',
          'POST /api/integrations/github/pr/analyze fetches PR files and computes Merge Guard recommendations.',
          'POST /api/integrations/github/fix-pr opens a branch and PR only upon explicit user action.',
          'POST /api/integrations/github/webhook verifies X-Hub-Signature-256 HMAC signatures.',
        ],
      },
    ],
  },
  {
    slug: 'ai-model-providers',
    category: 'Integrations',
    title: 'AI Model Providers',
    summary: 'Configuring Gemini, Groq, OpenRouter, or custom provider keys in the backend environment.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'routing', text: 'Provider configuration' },
      {
        type: 'p',
        text: 'Provider keys stay server-side only and are never returned to the client after saving. Check GET /api/meta/config to verify active llm.mode and llm.live flags.',
      },
    ],
  },
  {
    slug: 'local-models',
    category: 'Integrations',
    title: 'Local Model Configuration',
    summary: 'Running RepoRx AI review against a local Ollama instance with zero cloud egress.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'ollama', text: 'Ollama environment variables' },
      {
        type: 'code',
        language: 'bash',
        filename: '.env',
        code: 'LLM_MODE=auto\nOLLAMA_BASE_URL=http://localhost:11434\nOLLAMA_MODEL=qwen2.5-coder:1.5b-instruct',
      },
    ],
  },
  {
    slug: 'external-scanners',
    category: 'Integrations',
    title: 'External Scanner Setup',
    summary: 'Enabling Semgrep, Gitleaks, Trivy, and OSV-scanner binaries for deeper SAST and dependency checks.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'binaries', text: 'Supported binaries' },
      {
        type: 'p',
        text: 'GET /api/meta/config reports exact availability under scanners (builtin_sast, gitleaks, semgrep, trivy, osv_scanner). Install the binaries in PATH or configure SEMGREP_PATH / GITLEAKS_PATH.',
      },
    ],
  },
  {
    slug: 'api-overview',
    category: 'API Reference',
    title: 'API Overview',
    summary: 'Base URLs, JSON envelope conventions, and health/config discovery endpoints.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'base-url', text: 'Base path' },
      {
        type: 'p',
        text: 'All API endpoints are mounted under /api. In development, Next.js defaults NEXT_PUBLIC_API_URL to http://localhost:8000. In production static export served by FastAPI, requests use same-origin /api paths.',
      },
      { type: 'h2', id: 'discovery', text: 'Health & configuration endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Description'],
        rows: [
          ['GET', '/api/health', 'Returns service status, version, env, demo_mode, and database status.'],
          ['GET', '/api/meta/config', 'Returns enabled feature flags, scanner availability, limits, and LLM mode.'],
          ['GET', '/api/meta/edge', 'Returns edge security and bundle storage configuration status.'],
        ],
      },
    ],
  },
  {
    slug: 'authentication',
    category: 'API Reference',
    title: 'Authentication',
    summary: 'Demo token minting when DEMO_MODE=true and Bearer JWT authentication via Supabase.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'demo-token', text: 'Mint a demo token' },
      {
        type: 'code',
        language: 'bash',
        filename: 'curl',
        code: 'curl -X POST http://localhost:8000/api/auth/demo-token \\\n  -H "Content-Type: application/json" \\\n  -d \'{"client_id": "web-demo-client-01"}\'',
      },
      { type: 'h2', id: 'me', text: 'Inspect current session' },
      {
        type: 'code',
        language: 'bash',
        filename: 'curl',
        code: 'curl http://localhost:8000/api/auth/me \\\n  -H "Authorization: Bearer <TOKEN>"',
      },
    ],
  },
  {
    slug: 'api-projects',
    category: 'API Reference',
    title: 'Projects',
    summary: 'Create, list, inspect, update, delete projects and retrieve CycloneDX SBOMs.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'Project endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Purpose'],
        rows: [
          ['GET', '/api/projects', 'List projects scoped to the current tenant.'],
          ['POST', '/api/projects', 'Create a project with name and optional template/stack.'],
          ['GET', '/api/projects/{project_id}', 'Fetch a single project by UUID.'],
          ['PATCH', '/api/projects/{project_id}', 'Update project metadata.'],
          ['DELETE', '/api/projects/{project_id}', 'Delete a project (owner principal required).'],
          ['GET', '/api/projects/{project_id}/sbom', 'Generate CycloneDX 1.5 SBOM from imported manifests.'],
        ],
      },
    ],
  },
  {
    slug: 'api-imports',
    category: 'API Reference',
    title: 'Imports',
    summary: 'Upload ZIP archives, import public GitHub repositories, and list project imports.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'Import endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Purpose'],
        rows: [
          ['POST', '/api/projects/{project_id}/imports/upload', 'Upload multipart .zip archive (25 MB zip, 250 MB unpacked, 2,500 files, 20,000 entries).'],
          ['POST', '/api/projects/{project_id}/imports/github', 'Clone/fetch public GitHub repo with optional ref (archive fallback supported).'],
          ['GET', '/api/projects/{project_id}/imports', 'List import records for the project.'],
          ['GET', '/api/projects/{project_id}/imports/diff', 'Compare two import manifests (added, removed, modified, SHA-256 delta).'],
        ],
      },
    ],
  },
  {
    slug: 'api-intelligence',
    category: 'API Reference',
    title: 'Intelligence',
    summary: 'Retrieve extracted architecture graphs, routes, models, symbols, and run grounded AI review.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'Intelligence & AI Review' },
      {
        type: 'code',
        language: 'json',
        filename: 'GET /api/projects/{project_id}/intelligence',
        code: '{\n  "project_id": "uuid",\n  "import_id": "uuid",\n  "status": "ready",\n  "files": 42,\n  "languages": ["Python", "TypeScript"],\n  "frameworks": [{ "name": "fastapi", "evidence": "manifest", "confidence": "high" }],\n  "routes": [],\n  "models": [],\n  "graph": { "nodes": [], "edges": [], "mode": "static-ast+heuristic", "simulated": false }\n}',
      },
      {
        type: 'code',
        language: 'bash',
        filename: 'POST /api/projects/{project_id}/ai-review',
        code: 'curl -X POST http://localhost:8000/api/projects/<ID>/ai-review \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"question": "Trace auth middleware and tenant isolation", "provider_mode": "auto"}\'',
      },
    ],
  },
  {
    slug: 'api-source-files',
    category: 'API Reference',
    title: 'Source Files',
    summary: 'Read directory trees and sanitized file contents from an imported repository.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'Tree & file retrieval' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Response Fields'],
        rows: [
          ['GET', '/api/imports/{import_id}/tree', 'Returns { id, tree } recursive TreeEntry nodes.'],
          ['GET', '/api/imports/{import_id}/file?path=...', 'Returns { path, size, truncated, binary, content }.'],
        ],
      },
    ],
  },
  {
    slug: 'api-security-findings',
    category: 'API Reference',
    title: 'Security Findings',
    summary: 'Trigger scans, manage async scan jobs, update finding statuses, and run guided fixes.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'Security endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Description'],
        rows: [
          ['POST', '/api/runs/{run_id}/security/scan', 'Execute scan for run (returns ScanOut).'],
          ['GET', '/api/runs/{run_id}/security/findings', 'List recorded findings for run.'],
          ['PATCH', '/api/security/findings/{finding_id}', 'Update finding status (open, resolved, false_positive).'],
          ['POST', '/api/security/findings/{finding_id}/fix-prompt', 'Generate deterministic remediation prompt.'],
          ['POST', '/api/security/findings/{finding_id}/guided-fix', 'Generate plan or apply to isolated temp copy (?apply=true).'],
          ['GET', '/api/runs/{run_id}/security/compare', 'Compare latest two scan snapshots.'],
        ],
      },
    ],
  },
  {
    slug: 'api-github-integrations',
    category: 'API Reference',
    title: 'GitHub Integrations',
    summary: 'Inspect GitHub configuration, analyze pull requests, and open explicit fix PRs.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'endpoints', text: 'GitHub endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Description'],
        rows: [
          ['GET', '/api/integrations/github/status', 'Check whether GITHUB_TOKEN and webhook secret are set.'],
          ['POST', '/api/integrations/github/pr/analyze', 'Analyze PR diff and optionally post a Check Run.'],
          ['POST', '/api/integrations/github/fix-pr', 'Create branch + PR with user-approved file content.'],
          ['POST', '/api/integrations/github/webhook', 'Receive HMAC-verified GitHub pull_request webhooks.'],
        ],
      },
    ],
  },
  {
    slug: 'api-reports',
    category: 'API Reference',
    title: 'Reports',
    summary: 'Export security reports (HTML, JSON, PDF), SARIF findings, and signed proof bundles.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'exports', text: 'Export endpoints' },
      {
        type: 'table',
        headers: ['Method', 'Path', 'Notes'],
        rows: [
          ['GET', '/api/runs/{run_id}/report?format=html|json|pdf', 'HTML/JSON always available; PDF requires reportlab installed on server (503 if absent).'],
          ['GET', '/api/runs/{run_id}/security/findings/export?format=json|sarif|csv', 'Standard SARIF 2.1.0, CSV, or JSON export.'],
          ['GET', '/api/projects/{project_id}/sbom', 'CycloneDX JSON Software Bill of Materials derived from imported manifests.'],
          ['GET', '/api/runs/{run_id}/bundle', 'Downloads signed ZIP proof bundle with x-bundle-sha256 header.'],
          ['POST', '/api/bundles/verify', 'Verifies uploaded bundle signature, hash chain, and files.'],
        ],
      },
    ],
  },
  {
    slug: 'api-errors',
    category: 'API Reference',
    title: 'Error Responses',
    summary: 'Standard error JSON format, HTTP status codes, and rate-limit retry headers.',
    status: 'API',
    blocks: [
      { type: 'h2', id: 'shape', text: 'Error envelope' },
      {
        type: 'code',
        language: 'json',
        filename: 'error.json',
        code: '{\n  "error": {\n    "code": "SERVICE_UNAVAILABLE",\n    "message": "Imports require a configured database.",\n    "request_id": "req_01J..."\n  }\n}',
      },
    ],
  },
  {
    slug: 'privacy-and-data',
    category: 'Operations',
    title: 'Privacy & Data Handling',
    summary: 'How imported source code, secret redaction, and optional external AI egress are handled.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'data-flow', text: 'Data boundaries' },
      {
        type: 'p',
        text: 'Imported archives are scanned and secrets are redacted before storage. External LLM providers receive excerpts only when explicitly configured and invoked via AI Review; demo mode operates without external AI calls.',
      },
    ],
  },
  {
    slug: 'security-model',
    category: 'Operations',
    title: 'Security Model',
    summary: 'Audit hash chains, egress allowlists, import quarantine, and non-mutating guided fixes.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'controls', text: 'Built-in guardrails' },
      {
        type: 'ul',
        items: [
          'Tamper-evident SHA-256 event hash chain per run.',
          'Import path traversal checks, file caps, and quarantine on critical secret/taint thresholds.',
          'Guided Fix writes strictly to an isolated temporary copy; original import remains unchanged.',
        ],
      },
    ],
  },
  {
    slug: 'tenant-isolation',
    category: 'Operations',
    title: 'Tenant Isolation',
    summary: 'PostgreSQL Row-Level Security (RLS) and per-request tenant context enforcement.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'rls', text: 'Row-Level Security' },
      {
        type: 'p',
        text: 'Every tenant-scoped table enforces tenant_id isolation via PostgreSQL RLS policies and session context variables. You can trigger isolation verification from Security & Quality in the workspace.',
      },
    ],
  },
  {
    slug: 'troubleshooting',
    category: 'Operations',
    title: 'Troubleshooting',
    summary: 'Common setup issues including database unavailability, PDF 503 responses, and offline mode.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'common-issues', text: 'Common errors' },
      {
        type: 'table',
        headers: ['Symptom', 'Cause', 'Resolution'],
        rows: [
          ['404 Project not found during import', 'Stale project ID in browser storage or project deleted on another tab.', 'Switch project or re-submit: RepoRx clears stale active_project_id and creates a fresh project on the current account.'],
          ['429 Rate limit reached / EMAXCONNSESSION', 'Import quota exceeded or Postgres session pool limit hit on port 5432.', 'Use Supabase Transaction Pooler (:6543 with prepare_threshold=None) and wait for Retry-After window.'],
          ['AI Insights returns DETERMINISTIC_EVIDENCE_FALLBACK', 'Ollama not running, quarantined import, or schema/citation check rejected.', 'Start Ollama with qwen2.5-coder:1.5b-instruct and verify /api/meta/config shows llm.live=true.'],
          ['503 Backend is unavailable on Pages', 'Hybrid Cloudflare Quick Tunnel or local FastAPI stopped.', 'Ensure start_hybrid_demo.ps1 is running on the host machine, then click Retry API.'],
          ['GitHub PR analysis returns not_configured', 'GITHUB_TOKEN missing on backend.', 'Set GITHUB_TOKEN on the backend server.'],
        ],
      },
    ],
  },
  {
    slug: 'deployment',
    category: 'Operations',
    title: 'Deployment',
    summary: 'Building the static Next.js export and serving UI + FastAPI from a single container.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'static-export', text: 'Static export + FastAPI' },
      {
        type: 'p',
        text: 'next.config.mjs sets output: "export", producing static HTML/JS assets in out/ hosted on Cloudflare Pages (with functions/api/[[path]].js forwarding allowlisted routes over an origin-locked Cloudflare Tunnel to local FastAPI + Ollama + Supabase PostgreSQL), or served from FastAPI in a container. Hybrid demo mode requires the backend host machine to remain online.',
      },
    ],
  },
  {
    slug: 'configuration-reference',
    category: 'Operations',
    title: 'Configuration Reference',
    summary: 'Key environment variables controlling database, demo mode, LLM routing, and GitHub.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'env-vars', text: 'Environment variables' },
      {
        type: 'table',
        headers: ['Variable', 'Scope', 'Purpose'],
        rows: [
          ['NEXT_PUBLIC_API_URL', 'Frontend build', 'Backend base URL (defaults to http://localhost:8000 in dev).'],
          ['DATABASE_URL', 'Backend', 'PostgreSQL connection string for projects, imports, runs, findings.'],
          ['DEMO_MODE', 'Backend', 'Enables zero-key demo token minting when true.'],
          ['LLM_MODE', 'Backend', 'template, ollama, or cloud LLM routing mode.'],
          ['GITHUB_TOKEN', 'Backend', 'Enables GitHub PR Merge Guard and explicit Fix PRs.'],
        ],
      },
    ],
  },
  {
    slug: 'faq',
    category: 'Operations',
    title: 'FAQ',
    summary: 'Frequently asked questions about RepoRx architecture mapping, AI keys, and security checks.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'questions', text: 'Questions' },
      {
        type: 'p',
        text: 'Does RepoRx require an AI API key to map a repository? No. Repository import, AST/heuristic graph generation, Code Explorer, and local SAST checks work without any LLM API key.',
      },
    ],
  },
];
