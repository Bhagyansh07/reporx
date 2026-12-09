'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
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
  const {
    token,
    findings,
    activeProjectId,
    activeRun,
    selectedFindingId,
    setSelectedFindingId,
    loadFindings,
    runSecurityInspection,
    updateFindingStatus,
    openCodeFile,
    busy,
  } = useWorkspace();

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    selectedFindingId ? new Set([selectedFindingId]) : new Set(),
  );
  const [applyIsolated, setApplyIsolated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [plans, setPlans] = useState<GeneratedPlan[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [edgeNotice, setEdgeNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFindingId) return;
    setSelectedIds((prev) => {
      if (prev.has(selectedFindingId)) return prev;
      const next = new Set(prev);
      next.add(selectedFindingId);
      return next;
    });
    setSelectedFindingId(null);
  }, [selectedFindingId, setSelectedFindingId]);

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

  const findingSummary = useMemo(() => {
    let highCrit = 0;
    let open = 0;
    for (const f of findings) {
      if (f.severity === 'critical' || f.severity === 'high') highCrit += 1;
      if (f.status !== 'resolved' && f.status !== 'false_positive') open += 1;
    }
    return { highCrit, open };
  }, [findings]);

  const selectAll = () => setSelectedIds(new Set(findings.map((f) => f.id)));
  const selectCriticalHigh = () =>
    setSelectedIds(
      new Set(
        findings
          .filter((f) => f.severity === 'critical' || f.severity === 'high')
          .map((f) => f.id),
      ),
    );
  const selectOpen = () =>
    setSelectedIds(
      new Set(
        findings
          .filter((f) => f.status !== 'resolved' && f.status !== 'false_positive')
          .map((f) => f.id),
      ),
    );
  const clearSelection = () => setSelectedIds(new Set());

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
      tests_ran: false,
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

  const downloadRepairMarkdown = () => {
    if (plans.length === 0) return;
    const sections = plans.map((item, idx) => {
      const prompt = item.plan.prompt
        ? String(item.plan.prompt)
        : item.plan.message
          ? String(item.plan.message)
          : '';
      const diff = item.plan.diff ? String(item.plan.diff) : '';
      return [
        `## ${idx + 1}. ${item.rule} (${item.severity})`,
        item.file ? `- **Target:** \`${item.file}${item.line ? `:${item.line}` : ''}\`` : '',
        `- **Tests executed on host:** \`false\` (static verification only; original import untouched)`,
        '',
        prompt ? `### Remediation Instructions\n${prompt}` : '',
        diff ? `### Proposed Diff\n\`\`\`diff\n${diff.trimEnd()}\n\`\`\`` : '',
      ]
        .filter(Boolean)
        .join('\n');
    });
    const doc = [
      `# RepoRx AI Repair Pack`,
      `Generated: ${new Date().toISOString()}  `,
      `Run ID: \`${activeRun?.id ?? 'n/a'}\``,
      '',
      ...sections,
    ].join('\n\n');
    const blob = new Blob([doc], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporx-repair-pack-${(activeRun?.id ?? 'bundle').slice(0, 8)}.md`;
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
            Select recorded findings to generate backend-verified remediation plans. Applying fixes mutates only an isolated temporary copy (`tests_ran=false`).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeProjectId && (
            <Button
              size="sm"
              variant="subtle"
              loading={busy === 'scan'}
              onClick={() => void runSecurityInspection()}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Run Scan</span>
            </Button>
          )}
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
            variant="subtle"
            disabled={plans.length === 0}
            onClick={downloadRepairMarkdown}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Markdown</span>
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
            <div className="flex flex-wrap justify-center gap-2">
              {activeProjectId && (
                <Button
                  variant="primary"
                  loading={busy === 'scan'}
                  onClick={() => void runSecurityInspection()}
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Run Security Scan Now</span>
                </Button>
              )}
              <Button variant="subtle" onClick={() => onNavigate('security')}>
                <ShieldAlert className="h-4 w-4" />
                <span>Go to Security &amp; Quality</span>
              </Button>
            </div>
          }
        >
          {activeProjectId
            ? 'Run a security scan right here to discover vulnerabilities and generate guided fix plans.'
            : 'Import a project first, then run a security scan so RepoRx has real findings to build repair plans from.'}
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.2fr]">
          {/* Left: Issues Selection */}
          <Panel
            title="1. Select Findings"
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                {findingSummary.highCrit > 0 && (
                  <Badge tone="bad">{findingSummary.highCrit} crit/high</Badge>
                )}
                <Badge tone="neutral">
                  {selectedIds.size}/{findings.length} selected
                </Badge>
              </div>
            }
          >
            <div className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3">
              <Button size="sm" variant="subtle" onClick={selectAll}>
                Select all
              </Button>
              {findingSummary.highCrit > 0 && (
                <Button size="sm" variant="subtle" onClick={selectCriticalHigh}>
                  Critical &amp; High ({findingSummary.highCrit})
                </Button>
              )}
              {findingSummary.open > 0 && (
                <Button size="sm" variant="subtle" onClick={selectOpen}>
                  Open only ({findingSummary.open})
                </Button>
              )}
              {selectedIds.size > 0 && (
                <Button size="sm" variant="ghost" onClick={clearSelection}>
                  Clear
                </Button>
              )}
            </div>

            <div className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
              {findings.map((f) => {
                const checked = selectedIds.has(f.id);
                return (
                  <div
                    key={f.id}
                    className={`flex items-start gap-3 rounded-[8px] border p-3 transition ${
                      checked
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${f.rule}`}
                      checked={checked}
                      onChange={() => toggleId(f.id)}
                      className="mt-1 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleId(f.id)}
                          className="mono text-left font-semibold text-[var(--text-primary)]"
                        >
                          {f.rule}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={f.status === 'resolved' ? 'good' : 'muted'}>
                            {f.status || 'open'}
                          </Badge>
                          <Badge tone={severityTone(f.severity)}>{f.severity}</Badge>
                        </div>
                      </div>
                      <p className="mt-1 text-[var(--text-secondary)]">{f.message}</p>
                      {f.file && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                          <span>
                            {f.file}
                            {f.line ? `:${f.line}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              openCodeFile(f.file!, f.line ?? 1);
                              onNavigate('code_explorer');
                            }}
                            className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                          >
                            <Code2 className="h-3 w-3" />
                            <span>Inspect</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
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
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                Select one or more findings on the left and click <strong>Generate Repair Plans</strong>. JSON &amp; Markdown downloads unlock after backend remediation output is returned.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[rgba(141,183,154,0.3)] bg-[var(--good-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--good)]" />
                    <span>
                      Original repository import untouched. Plans built from sanitized server evidence.
                    </span>
                  </div>
                  <Badge tone="muted">tests_ran: false</Badge>
                </div>

                {plans.map((item) => {
                  const currentFinding = findings.find((f) => f.id === item.findingId);
                  const patched = item.plan.patched_content
                    ? String(item.plan.patched_content)
                    : null;
                  const diff = item.plan.diff ? String(item.plan.diff) : null;
                  const rescan =
                    item.plan.rescan && typeof item.plan.rescan === 'object'
                      ? (item.plan.rescan as {
                          ran?: boolean;
                          verification_status?: string;
                          same_rule_before?: number | null;
                          same_rule_remaining?: number | null;
                          findings_total?: number;
                        })
                      : null;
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
                        <div className="flex flex-wrap items-center gap-2">
                          <FileCode2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span className="mono font-semibold text-[var(--text-primary)]">
                            {item.rule}
                          </span>
                          <Badge tone={severityTone(item.severity)}>{item.severity}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={item.plan.applied ? 'good' : 'info'}>
                            {item.plan.applied ? 'Isolated copy patched' : 'Plan ready'}
                          </Badge>
                          {currentFinding && (
                            <Button
                              size="sm"
                              variant="subtle"
                              onClick={() =>
                                void updateFindingStatus(
                                  currentFinding.id,
                                  currentFinding.status === 'resolved' ? 'open' : 'resolved',
                                )
                              }
                            >
                              {currentFinding.status === 'resolved' ? 'Reopen finding' : 'Mark resolved'}
                            </Button>
                          )}
                        </div>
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

                      {rescan && (
                        <div className="grid grid-cols-3 gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] p-2.5 text-[11px]">
                          <div>
                            <div className="font-mono text-[9.5px] uppercase text-[var(--text-muted)]">Verification</div>
                            <div className="font-medium text-[var(--text-primary)]">
                              {rescan.verification_status ?? 'static'}
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[9.5px] uppercase text-[var(--text-muted)]">Before → After</div>
                            <div className="font-mono font-semibold text-[var(--text-primary)]">
                              {rescan.same_rule_before ?? '?'} → {rescan.same_rule_remaining ?? '?'}
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[9.5px] uppercase text-[var(--text-muted)]">Host tests</div>
                            <div className="font-mono text-[var(--text-secondary)]">false (safe)</div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                          Remediation Instructions
                        </span>
                        <CopyButton value={prompt} label="Copy plan" size="xs" />
                      </div>
                      <pre className="code-block max-h-[180px] whitespace-pre-wrap">{prompt}</pre>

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
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                              Isolated Copy Patched Output
                            </span>
                            <CopyButton value={patched} label="Copy patch" size="xs" />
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
