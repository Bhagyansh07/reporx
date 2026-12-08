import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Code2,
  Cpu,
  Layers,
  Plug,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { DocsShell } from '../../components/docs/DocsShell';

export default function DocsHomePage() {
  return (
    <DocsShell>
      <div className="space-y-10">
        <header className="border-b border-[var(--border)] pb-8">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
            Developer Documentation
          </p>
          <h1 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
            Everything you need to understand RepoRx.
          </h1>
          <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
            Technical guides, product concepts, API references and integration instructions.
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link className="btn btn-primary btn-sm" href="/docs/quickstart/">
              <span>Quickstart</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link className="btn btn-subtle btn-sm" href="/docs/local-setup/">
              Local setup
            </Link>
            <Link className="btn btn-subtle btn-sm" href="/docs/api-overview/">
              API reference
            </Link>
          </div>
        </header>

        {/* Getting Started & Core Concepts */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[
            {
              href: '/docs/introduction/',
              icon: BookOpen,
              label: 'Getting Started',
              title: 'Introduction & Local Setup',
              desc: 'Run the FastAPI backend and Next.js workspace locally or via Docker Compose.',
            },
            {
              href: '/docs/architecture-mapping/',
              icon: Layers,
              label: 'Core Concepts',
              title: 'Architecture & Relationships',
              desc: 'How AST extraction, import resolution, and inferred links map your codebase.',
            },
            {
              href: '/docs/system-map/',
              icon: Cpu,
              label: 'Product Guides',
              title: 'System Map & Code Explorer',
              desc: 'Cluster layers, inspect nodes and edges, and jump directly to source lines.',
            },
            {
              href: '/docs/api-overview/',
              icon: Terminal,
              label: 'API Reference',
              title: 'REST Endpoints & Schemas',
              desc: 'Projects, GitHub/ZIP imports, intelligence graphs, findings, and exports.',
            },
            {
              href: '/docs/github-integration/',
              icon: Plug,
              label: 'Integrations',
              title: 'GitHub, Ollama & Scanners',
              desc: 'Configure GITHUB_TOKEN for PR Merge Guard, local models, and Semgrep/Trivy.',
            },
            {
              href: '/docs/troubleshooting/',
              icon: ShieldAlert,
              label: 'Operations',
              title: 'Security Model & Troubleshooting',
              desc: 'Tenant isolation, audit chains, secret redaction, and common 503 diagnostics.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-5 transition hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                    {item.label}
                  </span>
                  <Icon className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" strokeWidth={1.75} />
                </div>
                <h2 className="mt-2.5 text-[15.5px] font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {item.desc}
                </p>
              </Link>
            );
          })}
        </section>

        {/* Popular Guides List */}
        <section className="border-t border-[var(--border)] pt-8">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Popular Guides</h2>
          <div className="mt-4 divide-y divide-[var(--border)] rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)]">
            {[
              ['/docs/importing-a-repository/', 'Importing a Repository', 'GitHub URLs, ZIP size caps, and automatic secret redaction'],
              ['/docs/evidence-and-confidence/', 'Evidence and Confidence', 'Confirmed AST edges vs inferred heuristic relationships'],
              ['/docs/pull-request-analysis/', 'Pull Request Analysis (Merge Guard)', 'PR diff risk scoring and optional GitHub Check Runs'],
              ['/docs/ai-repair-pack/', 'AI Repair Pack', 'Generating guided fix plans and applying patches to isolated copies'],
              ['/docs/api-reports/', 'Reports & Exports', 'HTML, JSON, PDF, SARIF, and signed proof bundles'],
            ].map(([href, title, sub]) => (
              <Link
                key={href}
                href={href}
                className="flex items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-[var(--surface-secondary)]"
              >
                <div>
                  <div className="text-sm font-medium text-[var(--text-primary)]">{title}</div>
                  <div className="text-xs text-[var(--text-secondary)]">{sub}</div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </Link>
            ))}
          </div>
        </section>

        {/* Latest Changelog Summary */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-5">
          <div className="flex items-start gap-3">
            <Code2 className="mt-0.5 h-4 w-4 text-[var(--text-muted)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Latest Release Notes
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Review recorded platform updates, honesty guardrails, and backend API additions.
              </p>
            </div>
          </div>
          <Link className="btn btn-subtle btn-sm" href="/changelog/">
            View Changelog
          </Link>
        </section>
      </div>
    </DocsShell>
  );
}
