'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  Cpu,
  Database,
  GitBranch,
  Layers,
} from 'lucide-react';

type LensKey = 'architecture' | 'execution' | 'dependencies' | 'data' | 'intelligence';

const LENSES: Array<{
  key: LensKey;
  label: string;
  icon: typeof Layers;
  caption: string;
}> = [
  {
    key: 'architecture',
    label: 'System Architecture',
    icon: Layers,
    caption: 'Tiered separation of Frontend, API endpoints, Backend services, Data models, and External boundaries.',
  },
  {
    key: 'execution',
    label: 'Execution Flow',
    icon: Activity,
    caption: 'Follow an incoming endpoint from route decorator through auth dependencies, services, and persistence.',
  },
  {
    key: 'dependencies',
    label: 'Dependency Mapping',
    icon: GitBranch,
    caption: 'Resolve Python AST imports and JS/TS module references alongside third-party manifest packages.',
  },
  {
    key: 'data',
    label: 'Data Relationships',
    icon: Database,
    caption: 'Inspect ORM model classes, schema files, and which routes or services read and mutate them.',
  },
  {
    key: 'intelligence',
    label: 'Evidence & Confidence',
    icon: Cpu,
    caption: 'Distinguish confirmed AST/convention facts from heuristic matches with explicit evidence tags.',
  },
];

export function ProductShowcase() {
  const [active, setActive] = useState<LensKey>('architecture');
  const current = LENSES.find((l) => l.key === active) ?? LENSES[0];

  return (
    <section className="border-b border-[var(--border)] bg-[var(--surface-main)] py-20 sm:py-24" id="product">
      <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Product Visual Showcase
            </p>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              One codebase index. Five analytical views.
            </h2>
          </div>
          <p className="max-w-md text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Every lens reads from the same static AST and heuristic index generated when you import a repository.
          </p>
        </div>

        <div
          className="mt-8 flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3"
          role="tablist"
          aria-label="Workspace lenses"
        >
          {LENSES.map((lens) => {
            const Icon = lens.icon;
            const selected = lens.key === active;
            return (
              <button
                key={lens.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(lens.key)}
                className={`inline-flex items-center gap-2 rounded-[6px] border px-3 py-1.5 text-[13px] font-medium transition ${
                  selected
                    ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-text)]'
                    : 'border-[var(--border)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{lens.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--bg-page)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-5 py-3">
            <span className="text-[13px] text-[var(--text-secondary)]">{current.caption}</span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Illustrative structure
            </span>
          </div>

          <div className="p-5 sm:p-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {active === 'architecture' && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                    {[
                      { tier: 'Frontend', dot: 'var(--cat-frontend)', items: ['app/page.tsx', 'components/Shell.tsx', 'lib/api.ts'] },
                      { tier: 'API', dot: 'var(--cat-api)', items: ['POST /api/projects', 'GET /intelligence', 'POST /security/scan'] },
                      { tier: 'Backend', dot: 'var(--cat-backend)', items: ['services/intelligence.py', 'services/security.py', 'services/runs.py'] },
                      { tier: 'Data', dot: 'var(--cat-data)', items: ['Project', 'ProjectImport', 'Finding'] },
                      { tier: 'External', dot: 'var(--cat-external)', items: ['GitHub REST API', 'PostgreSQL', 'Ollama / Cloud LLM'] },
                    ].map((col) => (
                      <div
                        key={col.tier}
                        className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-3.5"
                      >
                        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: col.dot }}
                          />
                          <span>{col.tier}</span>
                        </div>
                        <div className="mt-3 space-y-1.5">
                          {col.items.map((item) => (
                            <div
                              key={item}
                              className="rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--text-primary)]"
                            >
                              {item}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {active === 'execution' && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                    {[
                      ['01 · Ingress', 'POST /api/projects/{id}/imports/github', 'Validates GitHub URL and checks tenant rate limit.'],
                      ['02 · Quarantine & Scan', 'services/imports.py:prepare_files()', 'Redacts secrets and flags taint patterns before storage.'],
                      ['03 · AST Extraction', 'services/intelligence.py:_python_symbols_and_imports()', 'Parses Python AST and JS/TS imports into symbol tables.'],
                      ['04 · Graph Assembly', 'services/intelligence.py:_build_graph()', 'Outputs typed nodes and confirmed/inferred edges.'],
                    ].map(([step, fn, desc]) => (
                      <div
                        key={step}
                        className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4"
                      >
                        <div className="font-mono text-[11px] font-semibold text-[var(--cat-api)]">
                          {step}
                        </div>
                        <div className="mt-1.5 break-all font-mono text-xs font-medium text-[var(--text-primary)]">
                          {fn}
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {desc}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {active === 'dependencies' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
                      <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        Internal Module Imports
                      </div>
                      <div className="mt-3 space-y-2 font-mono text-xs">
                        {[
                          ['api/routes/projects.py', 'services/intelligence.py', 'import-from · high'],
                          ['services/intelligence.py', 'services/imports.py', 'import-from · high'],
                          ['components/ProjectsView.tsx', 'lib/api.ts', 'js-import · medium'],
                        ].map(([from, to, meta]) => (
                          <div
                            key={`${from}-${to}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] px-3 py-2"
                          >
                            <span className="text-[var(--text-primary)]">
                              {from} → {to}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">{meta}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
                      <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        Manifest SBOM Extraction
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Parses <code className="mono">package.json</code>, <code className="mono">requirements.txt</code>, and <code className="mono">pyproject.toml</code> directly from the imported archive into CycloneDX components.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px]">
                        {['fastapi', 'sqlalchemy', 'pydantic', 'next', 'react', 'httpx'].map((pkg) => (
                          <span
                            key={pkg}
                            className="rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-2 py-1 text-[var(--text-secondary)]"
                          >
                            {pkg}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {active === 'data' && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {[
                      { model: 'Project', table: 'projects', cols: ['id (uuid)', 'tenant_id (uuid)', 'name (text)', 'stack (jsonb)'] },
                      { model: 'ProjectImport', table: 'project_imports', cols: ['id (uuid)', 'kind (github|zip)', 'languages (text[])', 'status (ready|quarantined)'] },
                      { model: 'Finding', table: 'findings', cols: ['id (uuid)', 'severity', 'rule', 'file & line'] },
                    ].map((m) => (
                      <div
                        key={m.model}
                        className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                            {m.model}
                          </span>
                          <span className="rounded-[5px] border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
                            {m.table}
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1 font-mono text-[11.5px] text-[var(--text-secondary)]">
                          {m.cols.map((c) => (
                            <li key={c} className="rounded bg-[var(--bg-page)] px-2.5 py-1">
                              {c}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {active === 'intelligence' && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
                      <div className="font-mono text-xs font-semibold text-[var(--good)]">
                        Confirmed Static Evidence
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Edges produced by Python <code className="mono">ast.parse</code> or explicit relative JS/TS import resolution carry <code className="mono">confidence: high</code> and solid graph lines.
                      </p>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
                      <div className="font-mono text-xs font-semibold text-[var(--warn)]">
                        Inferred Relationships
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Heuristic matches (such as route-to-model naming hints or unresolved call targets) are marked <code className="mono">inferred: true</code> and rendered with dashed lines.
                      </p>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
