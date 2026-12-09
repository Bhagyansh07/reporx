'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  PackageCheck,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { ViewKey } from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import { CodeViewer } from '../CodeViewer';
import { Badge, Button, CopyButton, Empty, Panel, severityTone } from '../ui';

interface GeneratedPlan {
  findingId: string;
  rule: string;
  severity: string;
  file: string | null;
  line: number | null;
  plan: Record<string, unknown>;
}

export function RepairPackView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const { token, findings, activeRun, loadFindings, openCodeFile, busy } = useWorkspace();

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [applyIsolated, setApplyIsolated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [plans, setPlans] = useState<GeneratedPlan[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [edgeNotice, setEdgeNotice] = useState<string | null>(null);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedFindings = useMemo(
    () => findings.filter((f) => selectedIds.has(f.id)),
    [findings, selectedIds],
  );

  const generatePack = async () => {
    if (selectedFindings.length === 0) return;
    setGenerating(true);
    setErr(null);
    setEdgeNotice(null);
    const out: GeneratedPlan[] = [];
    try {
      for (const f of selectedFindings) {
        const [guidedRes, promptOut] = await Promise.all([
          token
            ? api.guidedFix(token, f.id, { apply: applyIsolated }).catch((guidedErr: unknown) => {
                const msg = guidedErr instanceof Error ? guidedErr.message : '';
                if (msg.includes('Not available on this deployment')) {
                  setEdgeNotice(
                    'Hosted Cloudflare proxy restricts /guided-fix isolation writes; showing server-generated remediation prompts from /fix-prompt.',
                  );
                }
                return null;
              })
            : Promise.resolve(null),
          token ? api.fixPrompt(token, f.id).catch(() => null) : Promise.resolve(null),
        ]);
        if (guidedRes || promptOut) {
          out.push({
            findingId: f.id,
            rule: f.rule,
            severity: f.severity,
            file: f.file,
            line: f.line,
            plan: {
              ...(guidedRes && typeof guidedRes === 'object' ? (guidedRes as Record<string, unknown>) : {}),
              ...(promptOut ? { prompt: promptOut.prompt, target_files: promptOut.target_files } : {}),
            },
          });
        }
      }
      setPlans(out);
      if (out.length === 0) {
        setErr('Backend did not return any remediation prompts or guided fix plans for the selected findings.');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to generate guided fix plans.');
    } finally {
      setGenerating(false);
    }
  };

  const downloadRepairJson = () => {
    if (plans.length === 0) return;
    const payload = {
      generated_at: new Date().toISOString(),
      run_id: activeRun?.id ?? null,
      isolation_note: 'Generated from backend guided-fix responses; original import never mutated.',
      plans,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporx-repair-pack-${(activeRun?.id ?? 'bundle').slice(0, 8)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[var(--accent)]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
              AI Repair Pack
            </p>
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
            Guided Fix Plans &amp; Isolated Remediation Packages
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Select recorded findings to generate backend-verified remediation plans. Applying fixes mutates only an isolated temporary copy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="subtle"
            onClick={() => void loadFindings()}
            disabled={!activeRun}
            loading={busy === 'findings'}
          >
            Refresh findings
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={plans.length === 0}
            onClick={downloadRepairJson}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Repair Pack JSON</span>
          </Button>
        </div>
      </div>

      {!activeRun || findings.length === 0 ? (
        <Empty
          title="No findings available for repair packaging"
          action={
            <Button variant="primary" onClick={() => onNavigate('security')}>
              <ShieldAlert className="h-4 w-4" />
              <span>Go to Security &amp; Quality</span>
            </Button>
          }
        >
          Run a build and execute a security scan first so RepoRx has real findings to build guided fix plans from.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.15fr]">
          {/* Left: Issues Selection */}
          <Panel
            title="1. Select Findings"
            actions={<Badge tone="neutral">{selectedIds.size} selected</Badge>}
          >
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {findings.map((f) => {
                const checked = selectedIds.has(f.id);
                return (
                  <label
                    key={f.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-[8px] border p-3 transition ${
                      checked
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(f.id)}
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="mono font-semibold text-[var(--text-primary)]">{f.rule}</span>
                        <Badge tone={severityTone(f.severity)}>{f.severity}</Badge>
                      </div>
                      <p className="mt-1 text-[var(--text-secondary)]">{f.message}</p>
                      {f.file && (
                        <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          {f.file}
                          {f.line ? `:${f.line}` : ''}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={applyIsolated}
                  onChange={(e) => setApplyIsolated(e.target.checked)}
                />
                <span>Apply guided fix in isolated temporary copy (never modifies original import)</span>
              </label>

              {edgeNotice && <p className="text-xs text-[var(--warn)]">{edgeNotice}</p>}
              {err && <p className="inline-error">{err}</p>}

              <Button
                variant="primary"
                disabled={selectedIds.size === 0}
                loading={generating}
                onClick={() => void generatePack()}
              >
                <PackageCheck className="h-4 w-4" />
                <span>Generate Repair Plans ({selectedIds.size})</span>
              </Button>
            </div>
          </Panel>

          {/* Right: Generated Repair Plans */}
          <Panel
            title="2. Repair Plan & Sanitization Status"
            actions={
              plans.length > 0 ? (
                <Badge tone="good">{plans.length} plan(s) verified</Badge>
              ) : (
                <Badge tone="muted">Not generated</Badge>
              )
            }
          >
            {plans.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                Select one or more findings on the left and click <strong>Generate Repair Plans</strong>. Downloads unlock only after real backend guided-fix output is returned.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-[8px] border border-[rgba(141,183,154,0.3)] bg-[var(--good-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--good)]" />
                  <span>
                    Original repository import untouched. Plans generated from sanitized server context.
                  </span>
                </div>

                {plans.map((item) => {
                  const patched = item.plan.patched_content
                    ? String(item.plan.patched_content)
                    : null;
                  const diff = item.plan.diff ? String(item.plan.diff) : null;
                  const prompt = item.plan.prompt
                    ? String(item.plan.prompt)
                    : item.plan.message
                      ? String(item.plan.message)
                      : JSON.stringify(item.plan, null, 2);

                  return (
                    <div
                      key={item.findingId}
                      className="space-y-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FileCode2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span className="mono font-semibold text-[var(--text-primary)]">
                            {item.rule}
                          </span>
                          <Badge tone={severityTone(item.severity)}>{item.severity}</Badge>
                        </div>
                        <Badge tone={item.plan.applied ? 'good' : 'info'}>
                          {item.plan.applied ? 'Isolated copy patched' : 'Plan ready'}
                        </Badge>
                      </div>

                      {item.file && (
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                          <span>
                            Target: {item.file}
                            {item.line ? `:${item.line}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              openCodeFile(item.file!, item.line ?? 1);
                              onNavigate('code_explorer');
                            }}
                            className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--surface-main)] px-2 py-0.5 text-[10.5px] text-[var(--accent-text)] hover:border-[var(--accent-border)]"
                          >
                            <Code2 className="h-3 w-3" />
                            <span>Inspect line</span>
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                          Remediation Instructions
                        </span>
                        <CopyButton value={prompt} label="Copy plan" size="xs" />
                      </div>
                      <pre className="code-block max-h-[180px]">{prompt}</pre>

                      {diff && (
                        <div>
                          <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                            Generated Diff
                          </div>
                          <CodeViewer code={diff} path={item.file ?? 'patch.diff'} language="diff" maxHeight="200px" />
                        </div>
                      )}

                      {patched && (
                        <div>
                          <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                            Isolated Copy Patched Output
                          </div>
                          <CodeViewer code={patched} path={item.file ?? 'patched.py'} maxHeight="220px" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
