'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  GitBranch,
  Loader2,
  Network,
  RotateCcw,
  ShieldAlert,
  UploadCloud,
} from 'lucide-react';
import type { AnalysisWorkflowState } from '../../lib/workspace';
import { Badge, Button } from '../ui';

export function AnalysisProgressView({
  state,
  hasGraph = false,
  onOpenMap,
  onDismiss,
}: {
  state: AnalysisWorkflowState;
  hasGraph?: boolean;
  onOpenMap: () => void;
  onDismiss: () => void;
}) {
  const completedCount = state.stages.filter((s) => s.status === 'done').length;

  return (
    <div className="mx-auto max-w-4xl py-4">
      <div className="overflow-hidden rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-main)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] text-[var(--accent)]">
              {state.kind === 'github' ? (
                <GitBranch className="h-4 w-4" />
              ) : (
                <UploadCloud className="h-4 w-4" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="atlas-panel-title text-xl font-semibold text-[var(--text-primary)]" aria-live="polite">
                  {state.error
                    ? 'Analysis stopped'
                    : state.quarantined
                      ? 'Import quarantined'
                      : state.completed
                        ? hasGraph
                        ? 'Architecture map ready'
                        : 'Import indexed (no graph nodes)'
                      : 'Analyzing repository...'}
                </h1>
                <Badge
                  tone={
                    state.error
                      ? 'bad'
                      : state.quarantined
                        ? 'warn'
                        : state.completed
                          ? hasGraph
                            ? 'good'
                            : 'warn'
                          : 'warn'
                  }
                >
                  {state.error
                    ? 'failed'
                    : state.quarantined
                      ? 'quarantined'
                      : state.completed
                        ? hasGraph
                          ? 'indexed'
                          : 'no-graph'
                        : 'running'}
                </Badge>
              </div>
              <p className="mt-0.5 break-all font-mono text-xs text-[var(--text-muted)]">
                {state.sourceLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {state.completed && hasGraph && (
              <Button variant="primary" onClick={onOpenMap}>
                <Network className="h-4 w-4" />
                <span>Open System Map</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
            {state.completed && !hasGraph && (
              <Badge tone="warn">No graph nodes to display</Badge>
            )}
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              {state.completed ? 'Back to Import' : 'Dismiss'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-[1.35fr_0.9fr]">
          <div className="space-y-2">
            <div className="mb-3 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Pipeline stages</span>
              <span className="font-mono text-[var(--text-muted)]">
                {completedCount}/{state.stages.length}
              </span>
            </div>

            {state.stages.map((stage) => (
              <div
                key={stage.key}
                className={`flex items-start gap-3 rounded-[8px] border px-3.5 py-2.5 ${
                  stage.status === 'active'
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                    : stage.status === 'done'
                      ? 'border-[var(--border)] bg-[var(--surface-subtle)]'
                      : stage.status === 'error'
                        ? 'border-[rgba(215,127,116,0.35)] bg-[var(--bad-soft)]'
                        : 'border-[var(--border)] opacity-55'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {stage.status === 'done' ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--good)]" />
                  ) : stage.status === 'active' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                  ) : stage.status === 'error' ? (
                    <AlertTriangle className="h-4 w-4 text-[var(--bad)]" />
                  ) : (
                    <span className="inline-block h-4 w-4 rounded-full border border-[var(--border-strong)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    {stage.label}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {stage.detail}
                  </div>
                </div>
              </div>
            ))}

            {state.error && (
              <div role="alert" className="mt-3 rounded-[8px] border border-[rgba(215,127,116,0.35)] bg-[var(--bad-soft)] p-3.5 text-xs text-[var(--bad)]">
                <div className="font-semibold">Import failed</div>
                <p className="mt-1">{state.error}</p>
                <Button size="sm" variant="subtle" className="mt-3" onClick={onDismiss}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Try again</span>
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-page)] p-4">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Discovered Metadata</span>
              </div>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Files processed</dt>
                  <dd className="font-mono font-semibold text-[var(--text-primary)]">
                    {state.fileCount > 0 ? state.fileCount : state.completed ? 0 : 'Pending'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Languages</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {state.languages.length > 0 ? (
                      state.languages.map((lang) => (
                        <Badge key={lang} tone="accent">
                          {lang}
                        </Badge>
                      ))
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {state.completed ? 'None detected' : 'Pending'}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-secondary)]">Frameworks</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {state.frameworks.length > 0 ? (
                      state.frameworks.map((fw) => (
                        <Badge key={fw} tone="info">
                          {fw}
                        </Badge>
                      ))
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {state.completed ? 'None detected' : 'Pending'}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            {state.quarantined && (
              <div className="rounded-[10px] border border-[rgba(215,169,95,0.3)] bg-[var(--warn-soft)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warn)]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>Quarantined import</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-primary)]">
                  Safety checks quarantined this import. Files were redacted before indexing, so
                  the map, scans, and AI answers are advisory until the findings are reviewed in
                  Projects.
                </p>
              </div>
            )}

            {state.warnings.length > 0 && (
              <div className="rounded-[10px] border border-[rgba(215,169,95,0.3)] bg-[var(--warn-soft)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warn)]">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Notes &amp; Warnings</span>
                </div>
                <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-primary)]">
                  {state.warnings.map((w) => (
                    <li key={w}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
