'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Network,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

type TabKey = 'architecture' | 'execution' | 'dependencies' | 'data' | 'intelligence';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: typeof Layers;
  summary: string;
}> = [
  {
    key: 'architecture',
    label: 'System Architecture',
    icon: Layers,
    summary: 'Auto-clustered view separating UI clients, API boundary, domain services, storage models, and external gateways.',
  },
  {
    key: 'execution',
    label: 'Execution Flow',
    icon: Activity,
    summary: 'Trace how an incoming HTTP request propagates through middleware, service handlers, and persistence calls.',
  },
  {
    key: 'dependencies',
    label: 'Dependency Mapping',
    icon: GitBranch,
    summary: 'Discover cross-module imports, high fan-out files, and third-party package couplings across Python and TypeScript.',
  },
  {
    key: 'data',
    label: 'Data Relationships',
    icon: Database,
    summary: 'Inspect ORM models, table boundaries, tenant scoping keys, and which API routes read or mutate each entity.',
  },
  {
    key: 'intelligence',
    label: 'Code Intelligence',
    icon: Cpu,
    summary: 'AST symbol indexing paired with explicit evidence sources, confidence levels, and grounded AI review.',
  },
];

export function ProductShowcase() {
  const [active, setActive] = useState<TabKey>('architecture');
  const currentTab = TABS.find((t) => t.key === active) ?? TABS[0];

  return (
    <section className="py-20 sm:py-24" id="product">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-mint)]">
            Interactive Workspace Preview
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
            Five lenses over one connected codebase model.
          </h2>
          <p className="mt-3.5 text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
            Switch between architectural layers, request execution paths, import graphs, data models, and symbol-level intelligence.
          </p>
        </div>

        {/* Selectable Tabs */}
        <div
          className="mt-9 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-4"
          role="tablist"
          aria-label="Product capabilities"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = tab.key === active;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActive(tab.key)}
                className={`inline-flex items-center gap-2 rounded-[9px] border px-3.5 py-2 text-[13px] font-medium transition ${
                  isSelected
                    ? 'border-[var(--accent-mint)]/50 bg-[var(--accent-mint-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-glass)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${isSelected ? 'text-[var(--accent-mint)]' : 'text-[var(--text-muted)]'}`}
                  strokeWidth={1.75}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dynamic Visual Stage */}
        <div className="mt-6 overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] shadow-[var(--shadow-panel)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60 px-5 py-3">
            <p className="text-[13px] text-[var(--text-secondary)]">{currentTab.summary}</p>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Illustrative workspace model
            </span>
          </div>

          <div className="p-5 sm:p-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                {active === 'architecture' && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
                    {[
                      {
                        tier: 'FRONTEND',
                        accent: 'var(--accent-mint)',
                        items: ['app/orders/page.tsx', 'components/CartDrawer.tsx', 'lib/apiClient.ts'],
                      },
                      {
                        tier: 'API LAYER',
                        accent: 'var(--accent-blue)',
                        items: ['POST /api/orders', 'GET /api/orders/:id', 'authGuardMiddleware'],
                      },
                      {
                        tier: 'SERVICES',
                        accent: 'var(--accent-violet)',
                        items: ['OrderService', 'InventoryAllocator', 'InvoiceBuilder'],
                      },
                      {
                        tier: 'DATA',
                        accent: '#F59E0B',
                        items: ['Order (orders)', 'OrderItem (items)', 'LedgerEntry (ledger)'],
                      },
                      {
                        tier: 'EXTERNAL',
                        accent: '#38BDF8',
                        items: ['Stripe SDK', 'Redis Queue', 'Resend Mailer'],
                      },
                    ].map((col, idx) => (
                      <div
                        key={col.tier}
                        className="relative rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/80 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className="font-mono text-[10px] font-bold tracking-[0.08em]"
                            style={{ color: col.accent }}
                          >
                            {col.tier}
                          </span>
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: col.accent }}
                          />
                        </div>
                        <div className="mt-3 space-y-2">
                          {col.items.map((item) => (
                            <div
                              key={item}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-2.5 py-2 font-mono text-[11.5px] text-[var(--text-primary)]"
                            >
                              {item}
                            </div>
                          ))}
                        </div>
                        {idx < 4 && (
                          <ArrowRight className="absolute -right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-[var(--text-muted)] md:block" />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {active === 'execution' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
                      <span className="rounded bg-[var(--accent-blue-soft)] px-2 py-1 text-[var(--accent-blue)]">
                        ENTRY: POST /api/v1/orders
                      </span>
                      <span>→</span>
                      <span>verifySession()</span>
                      <span>→</span>
                      <span>OrderService.placeOrder()</span>
                      <span>→</span>
                      <span>OrderRepo.commit()</span>
                      <span>→</span>
                      <span className="text-[var(--accent-mint)]">201 Created</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                      {[
                        {
                          step: '01 · Ingress',
                          fn: 'routes/orders.py:29',
                          detail: 'Validates Pydantic payload & extracts tenant_id from JWT principal.',
                        },
                        {
                          step: '02 · Domain Logic',
                          fn: 'services/orders.py:64',
                          detail: 'Computes tax/totals and acquires idempotency lock key.',
                        },
                        {
                          step: '03 · Persistence',
                          fn: 'models/order.py:18',
                          detail: 'Writes Order + OrderItem rows inside single async DB transaction.',
                        },
                        {
                          step: '04 · Side Effect',
                          fn: 'workers/notify.py:12',
                          detail: 'Dispatches confirmation event (inferred async boundary).',
                        },
                      ].map((stage) => (
                        <div
                          key={stage.step}
                          className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4"
                        >
                          <div className="font-mono text-[11px] font-semibold text-[var(--accent-mint)]">
                            {stage.step}
                          </div>
                          <div className="mt-1.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                            {stage.fn}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {stage.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {active === 'dependencies' && (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_1fr]">
                    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          Resolved Import Edges
                        </span>
                        <span className="font-mono text-[11px] text-[var(--accent-mint)]">
                          Python AST + JS/TS Resolver
                        </span>
                      </div>
                      <div className="mt-3 space-y-2 font-mono text-xs">
                        {[
                          ['app/api/orders.py', 'app/services/orders.py', 'imports', 'high'],
                          ['app/services/orders.py', 'app/models/order.py', 'imports', 'high'],
                          ['web/app/checkout/page.tsx', 'web/lib/api.ts', 'js-import', 'medium'],
                          ['app/services/orders.py', 'stripe (external)', 'depends-on', 'low'],
                        ].map(([src, dst, kind, conf]) => (
                          <div
                            key={`${src}-${dst}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-3 py-2"
                          >
                            <div className="flex items-center gap-2 text-[var(--text-primary)]">
                              <span>{src}</span>
                              <span className="text-[var(--text-muted)]">→</span>
                              <span className="text-[var(--accent-blue)]">{dst}</span>
                            </div>
                            <span className="rounded bg-white/5 px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
                              {kind} · {conf}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4">
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        Manifest &amp; External Packages
                      </span>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {['fastapi 0.115', 'sqlalchemy 2.0', 'pydantic 2.10', 'next 15.5', 'react 19.0', 'stripe 11.1', 'redis 5.2'].map(
                          (pkg) => (
                            <span
                              key={pkg}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]"
                            >
                              {pkg}
                            </span>
                          ),
                        )}
                      </div>
                      <p className="mt-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Separates internal module coupling from third-party SDK dependencies so refactoring blast radius is visible before you touch a file.
                      </p>
                    </div>
                  </div>
                )}

                {active === 'data' && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[
                      {
                        name: 'Tenant',
                        table: 'tenants',
                        fields: ['id: UUID (PK)', 'name: str', 'plan: str', 'created_at: datetime'],
                        touchedBy: 'middleware/auth.py, routes/tenants.py',
                      },
                      {
                        name: 'Project',
                        table: 'projects',
                        fields: ['id: UUID (PK)', 'tenant_id: UUID (FK)', 'name: str', 'stack: JSONB'],
                        touchedBy: 'routes/projects.py, services/projects.py',
                      },
                      {
                        name: 'ProjectImport',
                        table: 'project_imports',
                        fields: ['id: UUID (PK)', 'project_id: UUID (FK)', 'languages: text[]', 'status: str'],
                        touchedBy: 'routes/imports.py, services/intelligence.py',
                      },
                    ].map((model) => (
                      <div
                        key={model.name}
                        className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                            {model.name}
                          </span>
                          <span className="rounded bg-[var(--warn-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--warn)]">
                            {model.table}
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1.5 font-mono text-[11.5px] text-[var(--text-secondary)]">
                          {model.fields.map((f) => (
                            <li
                              key={f}
                              className="rounded bg-[var(--surface-glass)] px-2 py-1"
                            >
                              {f}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                          Used in: {model.touchedBy}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {active === 'intelligence' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          Evidence &amp; Confidence Ledger
                        </span>
                        <span className="font-mono text-[11px] text-[var(--accent-mint)]">
                          Honest extraction
                        </span>
                      </div>
                      <div className="mt-3 space-y-2.5 text-xs">
                        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-glass)] p-3">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--good)]" />
                          <div>
                            <div className="font-semibold text-[var(--text-primary)]">
                              Confirmed AST Edge · python-ast
                            </div>
                            <p className="mt-0.5 text-[var(--text-secondary)]">
                              Direct import and symbol call verified from parsed syntax tree.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-glass)] p-3">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" />
                          <div>
                            <div className="font-semibold text-[var(--text-primary)]">
                              Inferred Link · name-match-heuristic
                            </div>
                            <p className="mt-0.5 text-[var(--text-secondary)]">
                              Dashed edges mark heuristic route-to-model matches so nothing is misrepresented.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          Contextual AI Review Output
                        </span>
                        <Network className="h-4 w-4 text-[var(--accent-blue)]" />
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Ask targeted questions grounded in your project&apos;s indexed routes, models, and snippets—receiving file citations and architectural recommendations rather than generic chat filler.
                      </p>
                      <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[#0b111d] p-3 font-mono text-[11px] text-slate-300">
                        <div>Citations: backend/app/api/routes/imports.py:46</div>
                        <div className="mt-1 text-emerald-300">
                          Next action: Inspect upload_import size &amp; quarantine guard
                        </div>
                      </div>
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
