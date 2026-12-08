'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Code2,
  GitPullRequest,
  Layers,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { SITE } from '../../lib/site';
import { HeroCanvas } from './HeroCanvas';
import { ProductShowcase } from './ProductShowcase';

const HOW_IT_WORKS_STEPS = [
  ['01', 'Import codebase', 'Connect a public GitHub URL with optional ref or upload a project ZIP up to 25 MB.'],
  ['02', 'Scan & index', 'Secrets are redacted and files are indexed for language, framework, and manifest metadata.'],
  ['03', 'Build system map', 'AST and import resolution organize routes, models, services, and dependencies into a graph.'],
  ['04', 'Inspect source', 'Click any node or edge to trace connections and read exact source lines in Code Explorer.'],
  ['05', 'Review & repair', 'Run security checks, PR Merge Guard, grounded AI review, and isolated guided fix plans.'],
];

export function Hero() {
  return (
    <section className="border-b border-[var(--border)] bg-[var(--bg-page)] pt-12 pb-16 sm:pt-16 sm:pb-24">
      <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
        <div className="max-w-3xl">
          <p className="font-mono text-[11.5px] font-medium tracking-[0.04em] text-[var(--text-secondary)]">
            Codebase intelligence. Visual architecture. Evidence-grounded AI.
          </p>

          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.035em] text-[var(--text-primary)] sm:text-5xl lg:text-[54px] lg:leading-[1.06]">
            Understand the system behind your code.
          </h1>

          <p className="mt-4 max-w-2xl text-[16px] leading-[1.65] text-[var(--text-secondary)]">
            Turn unfamiliar repositories into interactive software maps. Explore architecture, trace dependencies, uncover risks and understand how your application actually works.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link className="btn btn-primary" href={SITE.app}>
              <span>Explore your codebase</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </Link>
            <Link className="btn btn-subtle" href={SITE.docs}>
              Read documentation
            </Link>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mt-12"
        >
          <HeroCanvas />
        </motion.div>
      </div>
    </section>
  );
}

export function ProblemAndSolutionSection() {
  return (
    <section className="border-b border-[var(--border)] bg-[var(--bg-page)] py-20 sm:py-24">
      <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
        {/* 3. Problem */}
        <div className="grid grid-cols-1 gap-10 border-b border-[var(--border)] pb-16 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              The Codebase Problem
            </p>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Repositories show files. Engineering teams need system topology.
            </h2>
          </div>
          <div className="space-y-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              When onboarding onto an inherited repository or reviewing high-risk pull requests, flat directory trees hide how HTTP endpoints, domain services, ORM models, and third-party APIs actually depend on one another.
            </p>
            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
              {[
                ['Hidden request paths', 'Routes, middleware, and services live across separate folders.'],
                ['Opaque blast radius', 'Changing a shared module without knowing its callers introduces regressions.'],
                ['Unverified AI summaries', 'Generic chat tools guess without citing indexed files or line numbers.'],
                ['Disconnected security logs', 'Findings sit in raw lists separated from the components they affect.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-3.5">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">{t}</div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 4. How RepoRx Solves It */}
        <div className="grid grid-cols-1 items-center gap-10 pt-16 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              How RepoRx Solves It
            </p>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Static extraction paired with an interactive node canvas.
            </h2>
            <p className="mt-3.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              RepoRx indexes your imported source deterministically—using Python AST parsing and JS/TS import heuristics—so every node, connection, and security finding traces back to an exact file path and confidence level.
            </p>
          </div>
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] p-5 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 text-[var(--text-muted)]">
              <span>Extraction Output Contract</span>
              <span>GET /api/projects/:id/intelligence</span>
            </div>
            <pre className="mt-3 overflow-x-auto text-[11.5px] leading-[1.65] text-[var(--text-primary)]">
{`{
  "languages": ["Python", "TypeScript"],
  "frameworks": [{ "name": "fastapi", "confidence": "high" }],
  "routes": 14,
  "models": 7,
  "graph": {
    "nodes": 48,
    "edges": 92,
    "mode": "static-ast+heuristic"
  }
}`}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CapabilityShowcases() {
  return (
    <section className="border-b border-[var(--border)] bg-[var(--surface-main)] py-20 sm:py-24" id="capabilities">
      <div className="mx-auto max-w-[1260px] space-y-20 px-5 sm:px-8">
        {/* 5. System Map Showcase */}
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <Layers className="h-3.5 w-3.5" />
              <span>System Map</span>
            </div>
            <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-3xl">
              Hierarchical architecture exploration without spaghetti graphs.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
              Nodes group naturally into Frontend, API, Backend Services, Data, and External layers. Collapse large layers, search modules, filter categories, and inspect incoming or outgoing edges in one drawer.
            </p>
          </div>
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-5">
            <div className="space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] px-3 py-2">
                <span className="text-[var(--text-primary)]">Frontend Group (collapsed)</span>
                <span className="text-[var(--cat-frontend)]">12 modules</span>
              </div>
              <div className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] px-3 py-2">
                <span className="text-[var(--text-primary)]">POST /api/runs/:id/security/scan</span>
                <span className="text-[var(--cat-api)]">route</span>
              </div>
              <div className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] px-3 py-2">
                <span className="text-[var(--text-primary)]">services/security.py · scan_run</span>
                <span className="text-[var(--cat-backend)]">python-ast</span>
              </div>
              <div className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] px-3 py-2">
                <span className="text-[var(--text-primary)]">Finding (findings)</span>
                <span className="text-[var(--cat-data)]">model</span>
              </div>
            </div>
          </div>
        </div>

        {/* 6 & 7. Code Explorer + AI Intelligence */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-6">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <Code2 className="h-3.5 w-3.5" />
              <span>Code Explorer</span>
            </div>
            <h3 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Jump directly from any graph node to source lines.
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Browse the imported directory tree, inspect syntax-highlighted code with line numbers, and see every symbol, route, model, and incoming reference in the active file.
            </p>
            <div className="mt-5 rounded-[8px] border border-[var(--code-border)] bg-[var(--code-bg)] p-3.5 font-mono text-[11.5px] text-[var(--code-fg)]">
              <div className="text-[#7B8374]">backend/app/api/routes/imports.py:128</div>
              <div className="mt-1.5">@router.get(&quot;/imports/&#123;import_id&#125;/tree&quot;)</div>
              <div>async def get_import_tree(import_id: UUID, ...):</div>
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-6">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <Bot className="h-3.5 w-3.5" />
              <span>AI Insights</span>
            </div>
            <h3 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Structured engineering intelligence, not chat bubbles.
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Ask architectural or security questions grounded in indexed files. Outputs separate source-backed facts from suggestions and clearly disclose when a fallback model is active.
            </p>
            <div className="mt-5 space-y-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-primary)]">Structured Sections</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">Summary · Evidence · Risks</span>
              </div>
              <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                Mode badge: live provider vs deterministic fallback
              </div>
            </div>
          </div>
        </div>

        {/* 8 & 9. Security / Merge Guard + AI Repair Pack */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-6">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Security &amp; Merge Guard</span>
            </div>
            <h3 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Real findings and PR diff risk analysis.
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Runs built-in secret, taint, and SAST rules with honest reporting for unconfigured external scanners. Merge Guard analyzes GitHub PR diffs for high-risk patterns and optional Check Runs.
            </p>
            <div className="mt-5 flex items-center gap-3 font-mono text-[11.5px]">
              <span className="rounded-[5px] border border-[rgba(215,127,116,0.35)] bg-[var(--bad-soft)] px-2.5 py-1 text-[var(--bad)]">
                BLOCK on Critical/High
              </span>
              <span className="rounded-[5px] border border-[var(--border)] bg-[var(--surface-main)] px-2.5 py-1 text-[var(--text-secondary)]">
                SARIF · HTML · JSON
              </span>
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-6">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <Wrench className="h-3.5 w-3.5" />
              <span>AI Repair Pack</span>
            </div>
            <h3 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Reviewable guided fixes in isolated copies.
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Select findings to generate remediation prompts and diff plans. Applying a fix modifies only an isolated temporary copy—your original repository import is never mutated without review.
            </p>
            <div className="mt-5 flex items-center gap-3 font-mono text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--border)] bg-[var(--surface-main)] px-2.5 py-1 text-[var(--text-secondary)]">
                <GitPullRequest className="h-3.5 w-3.5" />
                Explicit Fix PR optional
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section className="border-b border-[var(--border)] bg-[var(--bg-page)] py-20 sm:py-24" id="how-it-works">
      <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
            How It Works
          </p>
          <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            From repository import to verified system understanding.
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-5">
          {HOW_IT_WORKS_STEPS.map(([num, title, desc]) => (
            <div
              key={num}
              className="flex flex-col justify-between rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] p-5"
            >
              <div>
                <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
                  {num}
                </span>
                <h3 className="mt-2.5 text-[15px] font-semibold text-[var(--text-primary)]">
                  {title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {desc}
                </p>
              </div>
              <div className="mt-5 h-[2px] w-8 bg-[var(--accent)]" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DocsAndCtaSection() {
  return (
    <section className="bg-[var(--surface-main)] py-20 sm:py-24">
      <div className="mx-auto max-w-[1260px] space-y-16 px-5 sm:px-8">
        {/* 11. Documentation & DX */}
        <div className="grid grid-cols-1 items-center gap-10 rounded-[12px] border border-[var(--border)] bg-[var(--bg-page)] p-7 sm:p-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Documentation &amp; Developer Experience</span>
            </div>
            <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-3xl">
              Built to inspect, self-host, and extend.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
              Read complete guides on AST indexing, relationship confidence, GitHub Merge Guard, local Ollama setup, and every FastAPI endpoint contract.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link className="btn btn-subtle btn-sm" href="/docs/quickstart/">
                Quickstart
              </Link>
              <Link className="btn btn-subtle btn-sm" href="/docs/architecture-mapping/">
                Architecture Mapping
              </Link>
              <Link className="btn btn-subtle btn-sm" href="/docs/api-overview/">
                API Reference
              </Link>
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--code-border)] bg-[var(--code-bg)] p-4 font-mono text-xs text-[var(--code-fg)]">
            <div className="text-[#7B8374]"># Run full stack locally</div>
            <div className="mt-2">git clone https://github.com/Bhagyansh07/reporx</div>
            <div>docker compose up --build</div>
            <div className="mt-3 text-[#C6E96A]"># Open workspace → http://localhost:8000/app</div>
          </div>
        </div>

        {/* 12. Final Call to Action */}
        <div className="flex flex-col items-start justify-between gap-6 border-t border-[var(--border)] pt-14 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Stop reading unfamiliar code blindly.
            </h2>
            <p className="mt-2.5 text-[15px] text-[var(--text-secondary)]">
              Import a repository into RepoRx to map its components, inspect its routes, and review security evidence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link className="btn btn-primary" href={SITE.app}>
              <span>Open workspace</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </Link>
            <Link className="btn btn-subtle" href={SITE.docs}>
              Read documentation
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ProductExplorer() {
  return <ProductShowcase />;
}
