'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Code2,
  FileText,
  FolderTree,
  GitFork,
  Layers,
  ShieldAlert,
  Sparkles,
  Waypoints,
} from 'lucide-react';
import { SITE } from '../../lib/site';
import { HeroCanvas } from './HeroCanvas';
import { ProductShowcase } from './ProductShowcase';

const HOW_STEPS = [
  {
    num: '01',
    title: 'Import your repository.',
    body: 'Connect a public GitHub URL with optional branch ref, or upload a project ZIP archive directly into your workspace.',
  },
  {
    num: '02',
    title: 'Analyze the source code.',
    body: 'RepoRx indexes files, detects languages and frameworks, parses Python AST and JS/TS imports, and runs safety checks.',
  },
  {
    num: '03',
    title: 'Generate the system map.',
    body: 'Modules, API routes, services, data models, and external integrations are organized into an interactive layered graph.',
  },
  {
    num: '04',
    title: 'Explore every connection.',
    body: 'Click nodes and edges to trace incoming callers, outgoing dependencies, and inspect exact source lines inline.',
  },
  {
    num: '05',
    title: 'Understand with AI.',
    body: 'Ask architectural, security, or flow questions grounded in the actual indexed files and citations of your repository.',
  },
];

const SECONDARY_FEATURES = [
  {
    icon: Layers,
    title: 'Automatic Codebase Mapping',
    body: 'Extracts directories, entrypoints, route handlers, ORM models, and symbols automatically without manual diagramming.',
  },
  {
    icon: Waypoints,
    title: 'Interactive Architecture Graph',
    body: 'Pan, zoom, cluster by architectural tier, search nodes, and trace upstream or downstream impact on an infinite canvas.',
  },
  {
    icon: GitFork,
    title: 'Cross-Layer Dependency Discovery',
    body: 'Resolves internal relative imports alongside external packages and clearly separates confirmed AST links from inferred hints.',
  },
  {
    icon: Code2,
    title: 'Source-Level Code Inspection',
    body: 'Jump straight from any graph node into a syntax-highlighted code explorer with line numbers and symbol references.',
  },
  {
    icon: Sparkles,
    title: 'Contextual AI Explanations',
    body: 'Structured intelligence answers tied to real indexed files, routes, and findings—never generic ungrounded chat.',
  },
  {
    icon: ShieldAlert,
    title: 'Security & Quality Insights',
    body: 'Runs built-in secret, taint, and SAST rules with honest reporting for configured vs unconfigured external scanners.',
  },
  {
    icon: FileText,
    title: 'Exportable Architecture Reports',
    body: 'Generate engineering-grade HTML, JSON, SARIF, SBOM, and signed proof bundle exports directly from real backend data.',
  },
  {
    icon: FolderTree,
    title: 'Frontend-to-Backend Relationship Mapping',
    body: 'See how UI screens and client hooks connect to API routes, backend business logic, and database schemas in one view.',
  },
];

export function Hero() {
  return (
    <section className="reporx-hero-glow relative overflow-hidden border-b border-[var(--border-subtle)] pt-12 pb-16 sm:pt-16 sm:pb-24">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="max-w-3xl">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--accent-mint)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-mint)]" />
            Code intelligence. Visual architecture. AI-powered understanding.
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.06 }}
            className="mt-5 font-display text-4xl font-extrabold tracking-[-0.035em] text-[var(--text-primary)] sm:text-5xl lg:text-[58px] lg:leading-[1.06]"
          >
            See how your software actually works.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.12 }}
            className="mt-4 font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-secondary)] sm:text-2xl"
          >
            Turn complex codebases into living visual maps.
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.18 }}
            className="mt-4 max-w-2xl text-[15.5px] leading-relaxed text-[var(--text-secondary)]"
          >
            Import any supported repository. Understand its architecture, discover hidden dependencies, trace how data moves, and explore your entire software system visually.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.24 }}
            className="mt-7 flex flex-wrap items-center gap-3"
          >
            <Link className="btn btn-primary" href={SITE.app}>
              <span>Explore your codebase</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </Link>
            <a className="btn btn-subtle" href="#how-it-works">
              See how it works
            </a>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.28 }}
          className="mt-12"
        >
          <HeroCanvas />
        </motion.div>
      </div>
    </section>
  );
}

export function ProblemSection() {
  return (
    <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/45 py-20 sm:py-24">
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-blue)]">
            Why RepoRx Exists
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
            Your codebase shouldn&apos;t be a black box.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
            Joining an unfamiliar project or auditing a fast-growing repository usually means opening dozens of tabs and guessing which controller hits which service or table.
          </p>
          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              ['Large codebases', 'Hundreds of nested folders hide the real entrypoints.'],
              ['Complex dependencies', 'Circular or implicit imports obscure refactoring risk.'],
              ['Hidden API relationships', 'Route handlers and frontend callers drift out of sync.'],
              ['Cross-file execution paths', 'Control flow spans handlers, services, models, and external SDKs.'],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-glass)] p-3.5"
              >
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">{title}</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Contrast Visual */}
        <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5 shadow-[var(--shadow-panel)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
              From Folder Sprawl → Connected Topology
            </span>
            <span className="font-mono text-[11px] text-[var(--accent-mint)]">AST + Heuristics</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-glass)] p-3.5">
              <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                Raw File Tree
              </div>
              <pre className="mt-2.5 font-mono text-[11px] leading-[1.7] text-[var(--text-secondary)]">
{`src/
 ├─ api/routes/v1/
 ├─ core/security.py
 ├─ models/billing.py
 ├─ services/sync.py
 └─ workers/hooks.py`}
              </pre>
            </div>
            <div className="rounded-[10px] border border-[var(--accent-mint)]/30 bg-[var(--accent-mint-soft)]/40 p-3.5">
              <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent-mint)]">
                RepoRx System Map
              </div>
              <div className="mt-2.5 space-y-2 font-mono text-[11px] text-[var(--text-primary)]">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5">
                  POST /v1/sync → sync.py
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5">
                  sync.py → BillingModel
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5">
                  hooks.py ⋯ Stripe (inferred)
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ProductExplorer() {
  return <ProductShowcase />;
}

export function HowItWorks() {
  return (
    <section
      className="border-y border-[var(--border-subtle)] bg-[var(--bg-secondary)]/45 py-20 sm:py-24"
      id="how-it-works"
    >
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-mint)]">
            Workflow
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
            From repository import to living architecture in five clear stages.
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-5">
          {HOW_STEPS.map((step, idx) => (
            <motion.div
              key={step.num}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.32, delay: idx * 0.06 }}
              className="relative flex flex-col justify-between rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-primary)]/90 p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[var(--accent-mint)]">
                    {step.num}
                  </span>
                  {idx < HOW_STEPS.length - 1 && (
                    <ArrowRight className="hidden h-3.5 w-3.5 text-[var(--text-muted)] md:block" />
                  )}
                </div>
                <h3 className="mt-3 font-display text-[16px] font-semibold text-[var(--text-primary)]">
                  {step.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {step.body}
                </p>
              </div>
              <div className="mt-5 h-[2px] w-full rounded-full bg-[var(--surface-glass)]">
                <div
                  className="h-full rounded-full bg-[var(--accent-mint)]/70"
                  style={{ width: `${(idx + 1) * 20}%` }}
                />
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeatureGrid() {
  return (
    <section className="py-20 sm:py-24" id="features">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[0.9fr_1.3fr]">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-blue)]">
              Capabilities
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Engineered for deep architectural clarity, not surface checklists.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Every capability inside RepoRx connects directly back to real source files, parsed symbols, route definitions, and verified evidence.
            </p>

            {/* Editorial Highlight Split Preview */}
            <div className="mt-7 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-mint)]">
                Honest Evidence Policy
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                External scanners (Semgrep, Gitleaks, Trivy, OSV) and OpenTelemetry runtime traces are clearly labeled when configured vs not run. Inferred edges are visually dashed and never disguised as confirmed AST links.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {SECONDARY_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/75 p-5 transition hover:border-[var(--border-strong)]"
                >
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-glass)] text-[var(--accent-mint)]">
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <h3 className="mt-3.5 font-display text-[15.5px] font-semibold text-[var(--text-primary)]">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {feat.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function TrustSection() {
  return (
    <section
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/45 py-20 sm:py-24"
      id="architecture"
    >
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-mint)]">
              Not Just Another Code Viewer
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Understand how parts relate, not just where files sit.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Standard repository browsers show alphabetical folders. RepoRx builds a queryable relationship graph between pages, routes, services, data models, and external dependencies—then lets you inspect any source line in context.
            </p>
          </div>

          <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5 shadow-[var(--shadow-panel)]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-glass)] p-4">
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                  Static Code Viewer
                </span>
                <ul className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]">
                  <li>• Flat directory browsing</li>
                  <li>• Manual grep for callers</li>
                  <li>• No route-to-model trace</li>
                  <li>• Disconnected security logs</li>
                </ul>
              </div>
              <div className="rounded-[10px] border border-[var(--accent-mint)]/35 bg-[var(--accent-mint-soft)]/35 p-4">
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent-mint)]">
                  RepoRx Intelligence
                </span>
                <ul className="mt-3 space-y-2 text-xs text-[var(--text-primary)]">
                  <li>• Layered node-based System Map</li>
                  <li>• Instant incoming &amp; outgoing links</li>
                  <li>• Inline AST code &amp; route drill-down</li>
                  <li>• Findings mapped to source files</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CtaSection() {
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="reporx-hero-glow flex flex-col items-start justify-between gap-8 rounded-[18px] border border-[var(--border-strong)] bg-[var(--bg-secondary)] p-8 shadow-[var(--shadow-float)] sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Stop guessing how your software works.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
              Bring your codebase into RepoRx and explore the system behind the code.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link className="btn btn-primary" href={SITE.app}>
              <span>Start exploring</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </Link>
            <Link className="btn btn-subtle" href={SITE.docs}>
              Read docs
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
