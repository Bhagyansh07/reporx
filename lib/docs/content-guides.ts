import type { DocArticle } from './types';

export const DOCS_GUIDES: DocArticle[] = [
  {
    slug: 'introduction',
    category: 'Getting Started',
    title: 'Introduction',
    summary:
      'What RepoRx does, how it combines static codebase extraction with visual architecture mapping, and what is verified vs configuration-dependent.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'overview', text: 'Overview' },
      {
        type: 'p',
        text: 'RepoRx is a codebase intelligence and visual architecture platform. You import a repository via GitHub URL or ZIP archive, and RepoRx builds an indexed map of directories, files, frameworks, HTTP routes, data models, imports, and call hints.',
      },
      {
        type: 'callout',
        tone: 'note',
        title: 'Evidence-first design',
        text: 'RepoRx separates verified static extraction, simulated/demo evidence, and unconfigured capabilities. Missing external scanners or un-ingested runtime traces are reported honestly as Not Run rather than disguised as Passed.',
      },
      { type: 'h2', id: 'core-capabilities', text: 'Core capabilities' },
      {
        type: 'ul',
        items: [
          'Interactive System Map built on @xyflow/react with layer grouping and node/edge inspection.',
          'Code Explorer for browsing imported directory trees and syntax-highlighted files.',
          'Built-in secret, taint, and SAST checks plus guided fix plans in isolated temporary copies.',
          'GitHub Pull Request Merge Guard and optional Check Run posting when GITHUB_TOKEN is configured.',
          'Evidence-backed HTML, JSON, SARIF, CycloneDX SBOM, and signed proof bundle exports.',
        ],
      },
    ],
  },
  {
    slug: 'installation',
    category: 'Getting Started',
    title: 'Installation',
    summary: 'Prerequisites and repository clone steps for running RepoRx locally or in containers.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'prerequisites', text: 'Prerequisites' },
      {
        type: 'ul',
        items: [
          'Node.js 20+ and npm for the Next.js 15 frontend.',
          'Python 3.13+ for the FastAPI backend.',
          'PostgreSQL 16 (required for persisted projects, imports, runs, and security findings).',
          'Optional: Docker & Docker Compose for single-command full-stack startup.',
        ],
      },
      { type: 'h2', id: 'clone', text: 'Clone the repository' },
      {
        type: 'code',
        language: 'bash',
        filename: 'terminal',
        code: 'git clone https://github.com/Bhagyansh07/reporx.git\ncd reporx\nnpm install',
      },
    ],
  },
  {
    slug: 'local-setup',
    category: 'Getting Started',
    title: 'Local Setup',
    summary: 'Run the Next.js frontend and FastAPI backend in development mode or via Docker Compose.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'docker-compose', text: 'Option A: Full stack with Docker Compose' },
      {
        type: 'code',
        language: 'bash',
        filename: 'terminal',
        code: 'docker compose up --build\n# Serves combined UI + API on http://localhost:8000',
      },
      { type: 'h2', id: 'dev-servers', text: 'Option B: Separate dev servers' },
      {
        type: 'p',
        text: 'Start FastAPI on port 8000 and Next.js on port 3000. In development mode, next.config.mjs points NEXT_PUBLIC_API_URL to http://localhost:8000 automatically.',
      },
      {
        type: 'code',
        language: 'bash',
        filename: 'backend + frontend',
        code: '# Terminal 1 (Backend)\ncd backend\npython -m uvicorn app.main:app --reload --port 8000\n\n# Terminal 2 (Frontend)\nnpm run dev',
      },
    ],
  },
  {
    slug: 'quickstart',
    category: 'Getting Started',
    title: 'Quickstart',
    summary: 'Go from an empty workspace to an interactive System Map in under two minutes.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'steps', text: 'Four-step workflow' },
      {
        type: 'ul',
        items: [
          'Open /app/ in your browser. In DEMO_MODE, RepoRx mints a scoped workspace token automatically.',
          'On Home / Import, enter a public GitHub repository URL or drag-and-drop a .zip archive.',
          'Watch the real backend pipeline extract files, redact secrets, and index AST/import metadata.',
          'Open System Map to explore layered components, or jump into Code Explorer and Security & Quality.',
        ],
      },
    ],
  },
  {
    slug: 'importing-a-repository',
    category: 'Getting Started',
    title: 'Importing a Repository',
    summary: 'How GitHub and ZIP imports work, archive safety limits, and automatic secret redaction.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'import-modes', text: 'Supported import sources' },
      {
        type: 'table',
        headers: ['Source', 'Endpoint', 'Notes'],
        rows: [
          ['GitHub URL', 'POST /api/projects/{id}/imports/github', 'Supports public HTTPS URLs and optional branch/tag ref.'],
          ['ZIP Upload', 'POST /api/projects/{id}/imports/upload', 'Multipart form upload; max 25 MB compressed, 250 MB uncompressed, 10 MB per file, 20,000 raw entries, and 2,500 extracted files.'],
        ],
      },
      { type: 'h2', id: 'safety-pipeline', text: 'Safety checks on import' },
      {
        type: 'p',
        text: 'During import preparation (backend/app/services/imports.py), binary files and path traversal entries are filtered, expansion ratio is checked against zip bombs, and matched secrets are redacted before storing files for inspection.',
      },
    ],
  },
  {
    slug: 'first-analysis',
    category: 'Getting Started',
    title: 'First Analysis',
    summary: 'Understanding what happens after an import completes and how to trigger security scans.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'static-index', text: 'Automatic static indexing' },
      {
        type: 'p',
        text: 'Once an import finishes, requesting GET /api/projects/{project_id}/intelligence parses manifests, detects frameworks and routes, extracts Python AST symbols and JS/TS imports, and builds the graph.',
      },
      { type: 'h2', id: 'security-run', text: 'Running a security scan' },
      {
        type: 'p',
        text: 'Security scans run against a Run record. From Build & Spec or Security & Quality, start a build run and execute Run Safety Scan (or launch an async scan job) to populate findings and SARIF/HTML/JSON reports.',
      },
    ],
  },
  {
    slug: 'how-analysis-works',
    category: 'Core Concepts',
    title: 'How Codebase Analysis Works',
    summary: 'Deterministic AST parsing combined with targeted path and regex heuristics.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'deterministic', text: 'Deterministic pipeline' },
      {
        type: 'p',
        text: 'Static intelligence in backend/app/services/intelligence.py does not depend on an external LLM key. Python files are parsed with Python’s standard ast module, while TypeScript/JavaScript files are scanned with regex import and declaration extractors.',
      },
      {
        type: 'callout',
        tone: 'warn',
        title: 'Scope boundary',
        text: 'Static analysis is best-effort and not a full compiler type-checker. Dynamic runtime dependency injection or reflection may not appear as confirmed edges.',
      },
    ],
  },
  {
    slug: 'project-indexing',
    category: 'Core Concepts',
    title: 'Project Indexing',
    summary: 'How files, top directories, extensions, and entrypoints are cataloged per import.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'indexed-artifacts', text: 'Indexed metadata' },
      {
        type: 'ul',
        items: [
          'File tree structure exposed via GET /api/imports/{import_id}/tree.',
          'Extension counts and inferred languages.',
          'Detected entrypoints (main.py, app.py, server.py, manage.py, index.ts/tsx/js).',
          'Persisted lightweight index_meta stored on the import record for fast drill-down.',
        ],
      },
    ],
  },
  {
    slug: 'supported-languages',
    category: 'Core Concepts',
    title: 'Supported Languages',
    summary: 'Languages and frameworks recognized during repository indexing.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'languages', text: 'Language & framework matrix' },
      {
        type: 'table',
        headers: ['Ecosystem', 'Actual Analysis Depth', 'Framework / Recognition Scope'],
        rows: [
          ['Python (.py)', 'Full Python AST (functions, classes, decorators, imports, direct calls)', 'FastAPI, Flask, Django routes & SQLAlchemy/Django models'],
          ['TypeScript / JavaScript (.ts, .tsx, .js, .jsx)', 'Regex & path heuristics (relative imports, exported HTTP verbs, route conventions)', 'Next.js, React, Express (heuristic only; not compiler TS AST)'],
          ['Schemas & Manifests', 'Regex/JSON inspection of package.json, requirements.txt, pyproject.toml, schema.prisma', 'Prisma models plus manifest-only framework hints (e.g., Vue, NestJS, Spring)'],
          ['Other extensions (Go, Rust, Java, Ruby, PHP, C#, SQL, YAML, MD)', 'File tree & lexical BM25 retrieval only', 'Extension recognition and secret/taint scanning; no deep AST graph parsing'],
        ],
      },
    ],
  },
  {
    slug: 'architecture-mapping',
    category: 'Core Concepts',
    title: 'Architecture Mapping',
    summary: 'How raw extracted nodes are categorized into Frontend, API, Backend, Data, and External layers.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'layer-model', text: 'Five architectural tiers' },
      {
        type: 'p',
        text: 'The frontend graph adapter classifies backend nodes into five restrained visual tiers so large repositories remain legible left-to-right:',
      },
      {
        type: 'ul',
        items: [
          'Frontend: React/Next.js pages, UI components, hooks, and client services.',
          'API: FastAPI, Express, or Next.js route handlers and middleware.',
          'Backend: Domain services, Python modules, directories, classes, and functions.',
          'Data: SQLAlchemy, Django, or Prisma data models and schemas.',
          'External: Third-party libraries, external-module imports, and unresolved call targets.',
        ],
      },
    ],
  },
  {
    slug: 'relationship-types',
    category: 'Core Concepts',
    title: 'Relationship Types',
    summary: 'Understanding confirmed edges vs inferred edges across modules, routes, and models.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'edge-kinds', text: 'Edge vocabulary' },
      {
        type: 'table',
        headers: ['Kind', 'Visual Style', 'Meaning'],
        rows: [
          ['imports', 'Solid line', 'Resolved relative JS/TS or Python module import.'],
          ['calls', 'Solid line', 'Unique symbol call matched from Python AST.'],
          ['defines-route / defines-model', 'Solid line', 'File defines an HTTP route handler or ORM model.'],
          ['contains / declares', 'Solid line', 'Directory contains file, or file declares symbol.'],
          ['depends-on', 'Solid line', 'File imports an external package.'],
          ['mentions-model / calls-maybe', 'Dashed line', 'Inferred heuristic link (explicitly marked inferred: true).'],
        ],
      },
    ],
  },
  {
    slug: 'evidence-and-confidence',
    category: 'Core Concepts',
    title: 'Evidence and Confidence',
    summary: 'How RepoRx attaches provenance and confidence ratings to every extracted node and edge.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'confidence', text: 'Provenance fields' },
      {
        type: 'p',
        text: 'Every extracted route, model, symbol, node, and edge carries an evidence string (such as python-ast, file convention, decorator/call pattern, or name-match-heuristic) and a confidence level (high, medium, or low).',
      },
    ],
  },
  {
    slug: 'graph-exploration',
    category: 'Core Concepts',
    title: 'Graph Exploration',
    summary: 'Techniques for navigating dense repositories with layer clustering, filters, and selection history.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'hierarchical-view', text: 'Hierarchical exploration' },
      {
        type: 'p',
        text: 'When a repository contains dozens of extracted symbols, RepoRx automatically groups oversized tiers into expandable layer clusters so the default overview stays readable. Click Expand on any group node or toggle Cluster Layers in the canvas toolbar to inspect individual modules.',
      },
    ],
  },
  {
    slug: 'system-map',
    category: 'Product Guides',
    title: 'System Map',
    summary: 'Using the interactive React Flow canvas, layout controls, and right-side node/edge inspector.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'canvas-controls', text: 'Canvas controls' },
      {
        type: 'ul',
        items: [
          'Start Flow / Architecture Walkthrough — Static Analysis: animate directed traversal from a chosen entrypoint with Play, Pause/Resume, Step Backward/Forward, Speed (0.5x/1x/2x), Branch selection chips, and Open Source jump.',
          'Static walkthroughs visualize static dependency/call edges and do NOT execute uploaded repositories (recorded runtime execution traces are shown separately when OTel spans are ingested).',
          'Search nodes by label, kind, or file path to dim unrelated branches.',
          'Toggle architectural layer filters (Frontend, API, Backend, Data, External).',
          'Switch between Left-to-Right (LR) and Top-to-Bottom (TB) automatic Dagre layouts.',
          'Click any node or edge to inspect source evidence, confidence, and findings.',
        ],
      },
    ],
  },
  {
    slug: 'code-explorer',
    category: 'Product Guides',
    title: 'Code Explorer',
    summary: 'Three-pane repository file tree, syntax-highlighted viewer, and symbol reference panel.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'navigating-source', text: 'Navigating source files' },
      {
        type: 'p',
        text: 'Code Explorer fetches the real directory tree from GET /api/imports/{import_id}/tree and loads file text on demand via GET /api/imports/{import_id}/file. Selecting a node in System Map and clicking Open in Code Explorer highlights the target line directly.',
      },
    ],
  },
  {
    slug: 'ai-insights',
    category: 'Product Guides',
    title: 'AI Insights',
    summary: 'Context-grounded architecture and security review powered by configured LLM providers or honest fallback.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'grounded-context', text: 'How context is selected' },
      {
        type: 'p',
        text: 'POST /api/projects/{project_id}/ai-review runs deterministic lexical BM25 retrieval over imported source chunks (up to 5 top excerpts plus symbol hits) and sends verified citation targets to local Ollama (e.g., qwen2.5-coder:1.5b-instruct) or configured cloud providers.',
      },
      {
        type: 'callout',
        tone: 'warn',
        title: 'Provenance & fallback disclosure',
        text: 'Responses explicitly report LIVE_OLLAMA, LIVE_CLOUD_PROVIDER, DETERMINISTIC_EVIDENCE_FALLBACK (e.g., if quarantined or offline), or UNAVAILABLE. Fallback answers never pose as LLM reasoning.',
      },
    ],
  },
  {
    slug: 'security-analysis',
    category: 'Product Guides',
    title: 'Security Analysis',
    summary: 'Running local SAST rules, background scan jobs, and inspecting scanner execution status.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'scanners', text: 'Built-in vs external scanners' },
      {
        type: 'p',
        text: 'Built-in SAST and import secret/taint rules run without external binaries. Semgrep, Gitleaks, Trivy, and OSV-scanner run when installed in the environment; otherwise they are explicitly reported as not run.',
      },
    ],
  },
  {
    slug: 'understanding-findings',
    category: 'Product Guides',
    title: 'Understanding Findings',
    summary: 'Severity classifications, lifecycle status updates, and evidence fields on security findings.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'lifecycle', text: 'Finding lifecycle' },
      {
        type: 'p',
        text: 'Each finding includes severity (critical, high, medium, low, info), rule ID, file path, line number, redacted snippet, and status (open, resolved, false_positive). Updates persist via PATCH /api/security/findings/{finding_id}.',
      },
    ],
  },
  {
    slug: 'pull-request-analysis',
    category: 'Product Guides',
    title: 'Pull Request Analysis (Merge Guard)',
    summary: 'Analyzing GitHub PR diffs for secrets, injection risks, and optional Check Run posting.',
    status: 'Config-dependent',
    blocks: [
      { type: 'h2', id: 'merge-guard', text: 'How Merge Guard evaluates PRs' },
      {
        type: 'p',
        text: 'POST /api/integrations/github/pr/analyze fetches changed files from GitHub when GITHUB_TOKEN is configured, scans added lines for risky patterns, and returns a recommendation: allow, review, or block.',
      },
    ],
  },
  {
    slug: 'ai-repair-pack',
    category: 'Product Guides',
    title: 'AI Repair Pack',
    summary: 'Generating reviewable guided fix plans, testing patches in isolated temp copies, and packaging remediation bundles.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'guided-fix', text: 'Isolated-copy guided fixes' },
      {
        type: 'p',
        text: 'POST /api/security/findings/{finding_id}/fix-prompt builds a grounded remediation prompt, while /guided-fix builds a patch plan or applies it only to an isolated temporary copy—never mutating your original import—and performs static rescanning (`tests_ran: false`; arbitrary uploaded repo tests are not executed on host). Public Cloudflare edge deployments intentionally restrict /guided-fix while keeping /fix-prompt active.',
      },
    ],
  },
  {
    slug: 'comparing-versions',
    category: 'Product Guides',
    title: 'Comparing Project Versions',
    summary: 'Comparing uploaded/cloned import manifests (SHA-256 snapshot diff) and comparing scan findings across runs.',
    status: 'Core',
    blocks: [
      { type: 'h2', id: 'snapshot-diff', text: '1. Import snapshot diffing' },
      {
        type: 'p',
        text: 'GET /api/projects/{project_id}/imports/diff compares any two imported snapshots by stored SHA-256 manifest hashes and byte sizes, returning added, removed, modified, and unchanged files without re-reading redacted secrets. (Note: RepoRx compares stored import snapshots, not arbitrary remote Git commit history.)',
      },
      { type: 'h2', id: 'scan-diff', text: '2. Security scan baseline comparison' },
      {
        type: 'p',
        text: 'GET /api/runs/{run_id}/security/compare diffs the latest two stored scan snapshots for a build run and categorizes findings into new, resolved, and recurring counts.',
      },
    ],
  },
];
