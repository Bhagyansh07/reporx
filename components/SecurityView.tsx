'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  FileWarning,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useWorkspace } from '../lib/workspace';
import { api, downloadAuthorizedFile, errorMessage } from '../lib/api';
import type { Finding, ViewKey } from '../lib/types';
import { CodeViewer } from './CodeViewer';
import {
  Badge,
  Button,
  CopyButton,
  Empty,
  Panel,
  StatusDot,
  ViewHead,
  formatMs,
  severityTone,
} from './ui';

type SeverityFilter = 'all' | 'high_crit' | 'medium' | 'low_info' | 'open' | 'resolved';

interface FixEvidence {
  findingId: string;
  rule: string;
  severity: string;
  file?: string | null;
  line?: number | null;
  mode: 'guided_fix' | 'isolated_copy' | 'fix_prompt';
  edgeRestricted?: boolean;
  message?: string;
  prompt?: string;
  diff?: string;
  patched_content?: string;
  applied?: boolean;
  tests_ran?: boolean;
  rescan?: {
    ran?: boolean;
    findings_total?: number;
    same_rule_before?: number | null;
    same_rule_remaining?: number | null;
    verification_status?: string;
    note?: string;
    scanners?: Array<{ name?: string; status?: string; reason?: string }>;
  };
  limitations?: string[];
  github_pr?: { status?: string; message?: string; html_url?: string };
  raw: Record<string, unknown>;
}

export default function SecurityView({
  embedded = false,
  onNavigate,
}: {
  embedded?: boolean;
  onNavigate?: (view: ViewKey) => void;
}) {
  const {
    meta,
    policy,
    imports,
    intelligence,
    openCodeFile,
    setSelectedFindingId,
    isolation,
    rls,
    findings,
    scan,
    activeProjectId,
    activeRun,
    token,
    busy,
    loadPolicy,
    runIsolation,
    runRls,
    runScan,
    runSecurityInspection,
    loadFindings,
    updateFindingStatus,
    guidedFix,
  } = useWorkspace();

  const [scanJob, setScanJob] = useState<any>(null);
  const [scanJobMsg, setScanJobMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [fixPrMsg, setFixPrMsg] = useState<string | null>(null);
  const [fixBusyId, setFixBusyId] = useState<string | null>(null);
  const [fixPlan, setFixPlan] = useState<FixEvidence | null>(null);
  const [sevFilter, setSevFilter] = useState<SeverityFilter>('all');
  const [query, setQuery] = useState('');
  const [scanDelta, setScanDelta] = useState<{
    delta?: number;
    previous_findings?: number;
    latest_findings?: number;
    scans_count?: number;
  } | null>(null);

  useEffect(() => {
    if (!token || !scanJob?.id) return;
    if (['completed', 'failed', 'cancelled'].includes(scanJob.status)) return;
    const t = setInterval(async () => {
      try {
        const j = await api.getScanJob(token, scanJob.id);
        setScanJob(j);
        if (j.status === 'completed') void loadFindings();
      } catch (e: unknown) {
        setScanJobMsg(errorMessage(e));
      }
    }, 1500);
    return () => clearInterval(t);
  }, [token, scanJob?.id, scanJob?.status, loadFindings]);

  useEffect(() => {
    if (!token || !activeRun?.id) {
      setScanDelta(null);
      return;
    }
    let cancelled = false;
    void Promise.all([
      api.getScanHistory(token, activeRun.id).catch(() => []),
      api.compareScans(token, activeRun.id).catch(() => null),
    ]).then(([history, cmp]) => {
      if (cancelled) return;
      const cmpObj = (cmp && typeof cmp === 'object' ? cmp : {}) as Record<string, unknown>;
      setScanDelta({
        scans_count: Array.isArray(history) ? history.length : 0,
        delta: typeof cmpObj.delta === 'number' ? cmpObj.delta : undefined,
        previous_findings:
          typeof cmpObj.previous_findings === 'number' ? cmpObj.previous_findings : undefined,
        latest_findings:
          typeof cmpObj.latest_findings === 'number' ? cmpObj.latest_findings : undefined,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeRun?.id, findings.length, scan?.scan_id, token]);

  const counts = useMemo(() => {
    const base = { critical: 0, high: 0, medium: 0, low: 0, info: 0, open: 0, resolved: 0 };
    for (const finding of findings) {
      if (finding.severity === 'critical') base.critical += 1;
      else if (finding.severity === 'high') base.high += 1;
      else if (finding.severity === 'medium') base.medium += 1;
      else if (finding.severity === 'low') base.low += 1;
      else base.info += 1;
      if (finding.status === 'resolved') base.resolved += 1;
      else if (finding.status !== 'false_positive') base.open += 1;
    }
    return base;
  }, [findings]);

  const filteredFindings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return findings.filter((f) => {
      if (sevFilter === 'high_crit' && f.severity !== 'critical' && f.severity !== 'high') return false;
      if (sevFilter === 'medium' && f.severity !== 'medium') return false;
      if (sevFilter === 'low_info' && f.severity !== 'low' && f.severity !== 'info') return false;
      if (sevFilter === 'open' && (f.status === 'resolved' || f.status === 'false_positive')) return false;
      if (sevFilter === 'resolved' && f.status !== 'resolved') return false;
      if (!q) return true;
      return (
        (f.rule || '').toLowerCase().includes(q) ||
        (f.message || '').toLowerCase().includes(q) ||
        (f.file || '').toLowerCase().includes(q) ||
        (f.scanner || '').toLowerCase().includes(q)
      );
    });
  }, [findings, query, sevFilter]);

  const indexedPaths = useMemo(
    () => new Set((intelligence?.codebase_map?.files ?? []).map((p) => p.replace(/\\/g, '/'))),
    [intelligence?.codebase_map?.files],
  );
  const currentImport = imports.find((entry) => entry.id === intelligence?.import_id) ?? imports[0];

  const scannerCards = useMemo(() => {
    const rawScanners = ((scan as any)?.scanners ?? []) as Array<{
      name?: string;
      status?: string;
      reason?: string;
      mode?: string;
    }>;
    const findScanStatus = (key: string) =>
      rawScanners.find((s) => (s.name || '').toLowerCase().includes(key));

    const entries = [
      {
        id: 'builtin-sast',
        label: 'Built-in SAST',
        installed: true,
        scanRecord: findScanStatus('builtin') ?? findScanStatus('sast'),
        fallbackNote: 'Deterministic AST & taint rules',
      },
      {
        id: 'gitleaks',
        label: 'Gitleaks',
        installed: Boolean(meta?.scanners?.gitleaks),
        scanRecord: findScanStatus('gitleaks'),
        fallbackNote: 'Secret & token detection',
      },
      {
        id: 'semgrep',
        label: 'Semgrep',
        installed: Boolean(meta?.scanners?.semgrep),
        scanRecord: findScanStatus('semgrep'),
        fallbackNote: 'Static code pattern rules',
      },
      {
        id: 'osv-scanner',
        label: 'OSV-Scanner',
        installed: Boolean(meta?.scanners?.osv_scanner),
        scanRecord: findScanStatus('osv'),
        fallbackNote: 'Dependency CVE advisory check',
      },
      {
        id: 'trivy',
        label: 'Trivy',
        installed: Boolean(meta?.scanners?.trivy),
        scanRecord: findScanStatus('trivy'),
        fallbackNote: 'Not installed on host (reported not_run)',
      },
    ];
    return entries;
  }, [meta?.scanners, scan]);

  const requestRemediation = async (finding: Finding, apply: boolean) => {
    setFixBusyId(finding.id);
    setFixPrMsg(null);
    let edgeRestricted = false;
    let guided: Record<string, unknown> | null = null;
    let promptOut: { prompt: string; target_files: string[] } | null = null;

    try {
      if (token) {
        try {
          guided = (await api.guidedFix(token, finding.id, { apply })) as Record<string, unknown>;
        } catch (e: unknown) {
          const msg = errorMessage(e);
          if (msg.includes('Not available on this deployment')) {
            edgeRestricted = true;
          } else {
            // Fall back cleanly to fixPrompt if guidedFix returned non-fatal detail
            guided = await guidedFix(finding.id, { apply });
          }
        }
        promptOut = await api.fixPrompt(token, finding.id).catch(() => null);
      }

      const raw: Record<string, unknown> = {
        ...(guided ?? {}),
        ...(promptOut ? { prompt: promptOut.prompt, target_files: promptOut.target_files } : {}),
      };

      setFixPlan({
        findingId: finding.id,
        rule: finding.rule || finding.scanner || 'Security Issue',
        severity: finding.severity,
        file: finding.file,
        line: finding.line,
        mode: guided?.applied ? 'isolated_copy' : guided ? 'guided_fix' : 'fix_prompt',
        edgeRestricted,
        message: typeof raw.message === 'string' ? raw.message : undefined,
        prompt:
          typeof raw.prompt === 'string'
            ? raw.prompt
            : typeof raw.remediation === 'string'
              ? raw.remediation
              : undefined,
        diff: typeof raw.diff === 'string' ? raw.diff : undefined,
        patched_content: typeof raw.patched_content === 'string' ? raw.patched_content : undefined,
        applied: Boolean(raw.applied),
        tests_ran: typeof raw.tests_ran === 'boolean' ? raw.tests_ran : false,
        rescan:
          raw.rescan && typeof raw.rescan === 'object'
            ? (raw.rescan as FixEvidence['rescan'])
            : undefined,
        limitations: Array.isArray(raw.limitations) ? (raw.limitations as string[]) : undefined,
        raw,
      });
    } finally {
      setFixBusyId(null);
    }
  };

  return (
    <div className={embedded ? 'view embedded atelier-security' : 'view atelier-security'}>
      {!embedded && (
        <ViewHead
          code="Inspection"
          title="Security & Quality"
          description="Review repository intake findings, live scanner coverage, and grounded remediation evidence."
          aside={
            <>
              {onNavigate && findings.length > 0 && (
                <Button size="sm" variant="subtle" onClick={() => onNavigate('repair_pack')}>
                  <Wrench className="h-3.5 w-3.5" />
                  <span>Open AI Repair Pack</span>
                </Button>
              )}
              {onNavigate && (
                <Button size="sm" variant="subtle" onClick={() => onNavigate('history')}>
                  Scan history
                </Button>
              )}
              <Button size="sm" variant="subtle" onClick={() => void loadPolicy()} loading={busy === 'policy'}>
                Refresh
              </Button>
              <Button size="sm" variant="subtle" onClick={() => void loadFindings()} loading={busy === 'findings'}>
                Load issues
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => void runSecurityInspection()}
                loading={busy === 'scan'}
                disabled={!activeProjectId}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Run Security Scan</span>
              </Button>
            </>
          }
        />
      )}

      {embedded && (
        <div className="section-inline-head">
          <div>
            <h2>Safety checks</h2>
            <p>Optional checks to make sure data and access rules are working.</p>
          </div>
          <div className="actions">
            <Button size="sm" variant="subtle" onClick={() => void loadPolicy()} loading={busy === 'policy'}>
              Refresh
            </Button>
            <Button size="sm" variant="subtle" onClick={() => void loadFindings()} loading={busy === 'findings'}>
              Load issues
            </Button>
          </div>
        </div>
      )}

      {!embedded && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_1fr]">
          <Panel
            title="Repository intake"
            actions={
              currentImport && (
                <Badge tone={currentImport.status === 'quarantined' ? 'warn' : 'good'}>
                  {currentImport.status}
                </Badge>
              )
            }
          >
            {currentImport ? (
              <dl className="atlas-security-summary">
                <div>
                  <dt>Source</dt>
                  <dd className="truncate font-mono text-xs">{currentImport.source ?? currentImport.kind}</dd>
                </div>
                <div>
                  <dt>Potential secret matches</dt>
                  <dd>{currentImport.secret_findings}</dd>
                </div>
                <div>
                  <dt>Taint pattern matches</dt>
                  <dd>{currentImport.taint_findings}</dd>
                </div>
                <div>
                  <dt>Build scanner status</dt>
                  <dd>
                    {scan
                      ? `${scan.status} (${scan.findings ?? 0} issues · ${formatMs(scan.duration_ms)})`
                      : activeRun
                        ? 'Run initialized — click Run Security Scan'
                        : 'Ready for first scan'}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="panel-note">Import a repository in Home / Import to see its intake findings.</p>
            )}
          </Panel>

          <Panel
            title="Scanner Coverage"
            actions={
              scanDelta && (scanDelta.scans_count ?? 0) > 0 ? (
                <Badge tone="neutral">{scanDelta.scans_count} scan(s) logged</Badge>
              ) : (
                <Badge tone="muted">Honest telemetry</Badge>
              )
            }
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {scannerCards.map((sc) => {
                const status = sc.scanRecord?.status;
                const ran = status === 'ran';
                const notRun = status === 'not_run' || !sc.installed;
                return (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <StatusDot tone={ran || sc.installed ? 'good' : 'muted'} />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--text-primary)]">{sc.label}</div>
                        <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                          {sc.scanRecord?.reason || sc.fallbackNote}
                        </div>
                      </div>
                    </div>
                    <Badge tone={ran ? 'good' : notRun ? 'muted' : 'info'}>
                      {ran ? 'ran' : status ? String(status).replaceAll('_', ' ') : sc.installed ? 'ready' : 'not installed'}
                    </Badge>
                  </div>
                );
              })}
            </div>
            {typeof scanDelta?.delta === 'number' && (
              <p className="mt-2.5 text-[11.5px] text-[var(--text-secondary)]">
                Scan delta vs. previous scan:{' '}
                <strong className="text-[var(--text-primary)]">
                  {scanDelta.delta > 0 ? `+${scanDelta.delta}` : scanDelta.delta}
                </strong>{' '}
                finding(s) ({scanDelta.previous_findings ?? 0} → {scanDelta.latest_findings ?? 0}).
              </p>
            )}
          </Panel>
        </div>
      )}

      <Panel
        title="Issues found"
        actions={
          <div className="actions flex-wrap">
            {findings.length > 0 && (
              <>
                <Badge tone={counts.critical + counts.high > 0 ? 'bad' : 'muted'}>
                  {counts.critical + counts.high} critical/high
                </Badge>
                <Badge tone={counts.medium > 0 ? 'warn' : 'muted'}>{counts.medium} medium</Badge>
                <Badge tone="muted">{counts.open} open</Badge>
                <Badge tone="good">{counts.resolved} resolved</Badge>
              </>
            )}
            {activeRun && (
              <>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setExportMsg(null);
                    void downloadAuthorizedFile(
                      token,
                      `/runs/${activeRun.id}/security/findings/export?format=json`,
                      `findings-${activeRun.id.slice(0, 8)}.json`,
                    ).catch((e: unknown) => setExportMsg(errorMessage(e)));
                  }}
                >
                  Export JSON
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setExportMsg(null);
                    void downloadAuthorizedFile(
                      token,
                      `/runs/${activeRun.id}/security/findings/export?format=sarif`,
                      `findings-${activeRun.id.slice(0, 8)}.sarif.json`,
                    ).catch((e: unknown) => setExportMsg(errorMessage(e)));
                  }}
                >
                  Export SARIF
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setExportMsg(null);
                    void downloadAuthorizedFile(
                      token,
                      `/runs/${activeRun.id}/report?format=html`,
                      `report-${activeRun.id.slice(0, 8)}.html`,
                    ).catch((e: unknown) => setExportMsg(errorMessage(e)));
                  }}
                >
                  Report HTML
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setExportMsg(null);
                    void downloadAuthorizedFile(
                      token,
                      `/runs/${activeRun.id}/report?format=pdf`,
                      `report-${activeRun.id.slice(0, 8)}.pdf`,
                    ).catch((e: unknown) => setExportMsg(errorMessage(e)));
                  }}
                >
                  Report PDF
                </Button>
              </>
            )}
          </div>
        }
      >
        {exportMsg && <p className="inline-error mb-3">{exportMsg}</p>}

        {findings.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `All (${findings.length})`],
                  ['high_crit', `Critical/High (${counts.critical + counts.high})`],
                  ['medium', `Medium (${counts.medium})`],
                  ['low_info', `Low/Info (${counts.low + counts.info})`],
                  ['open', `Open (${counts.open})`],
                  ['resolved', `Resolved (${counts.resolved})`],
                ] as Array<[SeverityFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSevFilter(key)}
                  className={`rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition ${
                    sevFilter === key
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[210px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter rule, file, or message..."
                aria-label="Filter security issues"
                className="w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
              />
            </div>
          </div>
        )}

        {findings.length === 0 ? (
          <Empty
            title="No issues loaded"
            action={
              activeProjectId ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy === 'scan'}
                    onClick={() => void runSecurityInspection()}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Run Security Scan Now</span>
                  </Button>
                  {activeRun && (
                    <Button variant="subtle" size="sm" onClick={() => void loadFindings()} loading={busy === 'findings'}>
                      Load existing issues
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            {activeProjectId
              ? 'Run a security scan against this project to execute local scanners and inspect grounded findings.'
              : 'Import a GitHub repository or ZIP archive first, then run a security scan.'}
          </Empty>
        ) : filteredFindings.length === 0 ? (
          <Empty
            title="No findings match the active filter"
            action={
              <Button
                size="sm"
                variant="subtle"
                onClick={() => {
                  setSevFilter('all');
                  setQuery('');
                }}
              >
                Reset filters
              </Button>
            }
          >
            Adjust your severity pill or search term to inspect other recorded findings.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Issue</th>
                  <th>Where</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredFindings.map((finding) => {
                  const normFile = finding.file?.replace(/\\/g, '/');
                  const canOpen = Boolean(onNavigate && normFile && (indexedPaths.size === 0 || indexedPaths.has(normFile)));
                  return (
                    <tr key={finding.id}>
                      <td>
                        <Badge tone={severityTone(finding.severity)}>{finding.severity}</Badge>
                      </td>
                      <td>
                        <div className="cell-title">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="name">{finding.rule || finding.scanner || 'Issue'}</span>
                            {finding.scanner && (
                              <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                                {finding.scanner}
                              </span>
                            )}
                          </div>
                          <span className="cell-sub">{finding.message}</span>
                        </div>
                      </td>
                      <td className="mono dim">
                        {canOpen ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                            onClick={() => {
                              openCodeFile(finding.file!, finding.line);
                              onNavigate?.('code_explorer');
                            }}
                          >
                            <Code2 className="h-3 w-3 shrink-0" />
                            <span>
                              {finding.file}
                              {finding.line ? `:${finding.line}` : ''}
                            </span>
                          </button>
                        ) : (
                          <span>
                            {finding.file ?? finding.scanner ?? 'app'}
                            {finding.file && finding.line ? `:${finding.line}` : ''}
                          </span>
                        )}
                      </td>
                      <td>
                        <Badge
                          tone={
                            finding.status === 'resolved'
                              ? 'good'
                              : finding.status === 'false_positive'
                                ? 'muted'
                                : 'warn'
                          }
                        >
                          {finding.status || 'open'}
                        </Badge>
                      </td>
                      <td className="actions">
                        <Button
                          size="sm"
                          variant="subtle"
                          loading={fixBusyId === finding.id}
                          onClick={() => void requestRemediation(finding, false)}
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>Guided fix plan</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={fixBusyId === finding.id}
                          onClick={() => void requestRemediation(finding, true)}
                        >
                          Apply in isolated copy
                        </Button>
                        {onNavigate && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setSelectedFindingId(finding.id);
                              onNavigate('repair_pack');
                            }}
                          >
                            <Wrench className="h-3 w-3" />
                            <span>Repair Pack</span>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void updateFindingStatus(
                              finding.id,
                              finding.status === 'resolved' ? 'open' : 'resolved',
                            )
                          }
                        >
                          {finding.status === 'resolved' ? 'Reopen' : 'Resolve'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void updateFindingStatus(finding.id, 'false_positive')}
                        >
                          False positive
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {meta?.version && (
          <p className="meta-line" style={{ marginTop: 12 }}>
            App version {meta.version}
          </p>
        )}
      </Panel>

      {fixPlan && (
        <Panel
          title={`Guided Fix & Evidence · ${fixPlan.rule}`}
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={severityTone(fixPlan.severity)}>{fixPlan.severity}</Badge>
              <Badge tone={fixPlan.applied ? 'good' : 'info'}>
                {fixPlan.applied ? 'Isolated copy patched' : fixPlan.edgeRestricted ? 'Fix prompt (edge safe)' : 'Guided fix plan'}
              </Badge>
              <Badge tone="muted">tests_ran: {fixPlan.tests_ran ? 'true' : 'false'}</Badge>
              <Button size="sm" variant="ghost" onClick={() => setFixPlan(null)}>
                Close
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[rgba(141,183,154,0.3)] bg-[var(--good-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--good)]" />
                <span>
                  Original imported files are never mutated. Static rescan only (`tests_ran=false` — untrusted repo commands are not executed).
                </span>
              </div>
              {onNavigate && fixPlan.file && (
                <button
                  type="button"
                  onClick={() => {
                    openCodeFile(fixPlan.file!, fixPlan.line ?? 1);
                    onNavigate('code_explorer');
                  }}
                  className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-main)] px-2.5 py-1 font-mono text-[11px] text-[var(--accent-text)] hover:border-[var(--accent-border)]"
                >
                  <Code2 className="h-3 w-3" />
                  <span>
                    Inspect {fixPlan.file}
                    {fixPlan.line ? `:${fixPlan.line}` : ''}
                  </span>
                </button>
              )}
            </div>

            {fixPlan.edgeRestricted && (
              <div className="flex items-center gap-2 rounded-[8px] border border-[rgba(215,169,95,0.35)] bg-[var(--warn-soft)] px-3.5 py-2 text-xs text-[var(--text-primary)]">
                <FileWarning className="h-4 w-4 shrink-0 text-[var(--warn)]" />
                <span>
                  Hosted Cloudflare edge proxy blocks <code className="mono">/guided-fix</code> mutations; displaying server-generated remediation instructions from <code className="mono">/fix-prompt</code>.
                </span>
              </div>
            )}

            {fixPlan.rescan && (
              <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Verification</div>
                  <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                    {fixPlan.rescan.verification_status ?? (fixPlan.rescan.ran ? 'rescan complete' : 'static')}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Rule Before → After</div>
                  <div className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                    {fixPlan.rescan.same_rule_before ?? '?'} → {fixPlan.rescan.same_rule_remaining ?? '?'}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Isolated Findings</div>
                  <div className="mt-0.5 font-mono text-[var(--text-primary)]">
                    {fixPlan.rescan.findings_total ?? 0}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Host Test Exec</div>
                  <div className="mt-0.5 font-mono text-[var(--text-secondary)]">disabled (safe)</div>
                </div>
              </div>
            )}

            {fixPlan.prompt && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                    Remediation Prompt / Guidance
                  </span>
                  <CopyButton value={fixPlan.prompt} label="Copy prompt" size="xs" />
                </div>
                <pre className="code-block max-h-[200px] whitespace-pre-wrap">{fixPlan.prompt}</pre>
              </div>
            )}

            {fixPlan.diff && (
              <div>
                <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                  Proposed Unified Diff
                </div>
                <CodeViewer code={fixPlan.diff} path={fixPlan.file ?? 'patch.diff'} language="diff" maxHeight="220px" />
              </div>
            )}

            {fixPlan.applied && fixPlan.patched_content && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                    Isolated Copy Patched Content (Evidence Only)
                  </span>
                  <CopyButton value={fixPlan.patched_content} label="Copy patched content" size="xs" />
                </div>
                <CodeViewer
                  code={fixPlan.patched_content}
                  path={fixPlan.file ?? 'patched.py'}
                  highlightLine={fixPlan.line ?? undefined}
                  maxHeight="240px"
                />
                <details className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium text-[var(--text-secondary)]">
                    Create GitHub PR (explicit, permission-gated)
                  </summary>
                  <div className="mt-3 grid gap-2">
                    <input className="input" placeholder="https://github.com/owner/repo" id="fixpr-repo" />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input className="input" placeholder="base branch (e.g. main)" id="fixpr-base" defaultValue="main" />
                      <input className="input" placeholder="new branch (e.g. reporx/fix-issue)" id="fixpr-branch" />
                    </div>
                    <input
                      className="input"
                      placeholder="Commit message"
                      id="fixpr-commit"
                      defaultValue={`Fix: ${fixPlan.rule || 'security finding'}`}
                    />
                    <input
                      className="input"
                      placeholder="PR title"
                      id="fixpr-title"
                      defaultValue={`RepoRx guided fix: ${fixPlan.rule || 'security finding'}`}
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        if (!token) return;
                        const repo_url = (document.getElementById('fixpr-repo') as HTMLInputElement)?.value;
                        const base_branch = (document.getElementById('fixpr-base') as HTMLInputElement)?.value;
                        const new_branch = (document.getElementById('fixpr-branch') as HTMLInputElement)?.value;
                        const commit_message = (document.getElementById('fixpr-commit') as HTMLInputElement)?.value;
                        const pr_title = (document.getElementById('fixpr-title') as HTMLInputElement)?.value;
                        const file_path = String(fixPlan.file || '');
                        if (!repo_url || !base_branch || !new_branch || !file_path) {
                          setFixPrMsg('Missing repo/base/new branch/file path.');
                          return;
                        }
                        setFixPrMsg(null);
                        try {
                          const res = await api.createGithubFixPr(token, {
                            repo_url,
                            base_branch,
                            new_branch,
                            file_path,
                            file_content: String(fixPlan.patched_content),
                            commit_message,
                            pr_title,
                            pr_body: 'Created by RepoRx guided fix (explicit user action). Review before merge.',
                          });
                          setFixPlan((p) => (p ? { ...p, github_pr: res as FixEvidence['github_pr'] } : p));
                        } catch (e: unknown) {
                          setFixPlan((p) =>
                            p ? { ...p, github_pr: { status: 'error', message: errorMessage(e) } } : p,
                          );
                        }
                      }}
                    >
                      Create PR via GitHub API
                    </Button>
                    {fixPrMsg && <p className="inline-error">{fixPrMsg}</p>}
                    {fixPlan.github_pr && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        PR status: <strong className="mono">{fixPlan.github_pr.status}</strong> — {fixPlan.github_pr.message}
                      </p>
                    )}
                  </div>
                </details>
              </div>
            )}

            <details className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
              <summary className="cursor-pointer font-mono text-[11px] text-[var(--text-muted)]">
                Raw server response payload
              </summary>
              <pre className="code-block mt-2 max-h-[220px] whitespace-pre-wrap">
                {JSON.stringify(fixPlan.raw, null, 2)}
              </pre>
            </details>
          </div>
        </Panel>
      )}

      <div className="grid-two">
        <Panel title="Policy configuration" actions={<Badge tone="neutral">status</Badge>}>
          <p className="panel-note">
            Configured policy applies to build checks. Scanner results report whether each scanner ran.
          </p>
          {!policy ? (
            <Empty title="No safety info yet">Click Refresh to load it.</Empty>
          ) : (
            <div className="check-list">
              {[
                {
                  name: 'Egress allowlist',
                  ok: (policy.egress_allowlist?.length ?? 0) > 0,
                  detail:
                    (policy.egress_allowlist?.length ?? 0) > 0
                      ? `${policy.egress_allowlist.length} allowed destinations configured.`
                      : 'No allowlist configured (demo/default).',
                },
                {
                  name: 'Scan policy',
                  ok: !!policy.scan_policy && Object.keys(policy.scan_policy).length > 0,
                  detail: 'Rules that control safety scans.',
                },
                {
                  name: 'Approval rules',
                  ok: !!policy.approval_rules && Object.keys(policy.approval_rules).length > 0,
                  detail: 'Rules for actions that need approval.',
                },
                { name: 'Audit record', ok: true, detail: 'Build actions are recorded.' },
                ...(meta?.scanners
                  ? [
                      {
                        name: 'Gitleaks binary',
                        ok: Boolean(meta.scanners.gitleaks),
                        detail: meta.scanners.gitleaks
                          ? 'Installed on backend host.'
                          : 'Not installed (reported as not_run).',
                      },
                      {
                        name: 'Semgrep binary',
                        ok: Boolean(meta.scanners.semgrep),
                        detail: meta.scanners.semgrep
                          ? 'Installed on backend host.'
                          : 'Not installed (reported as not_run).',
                      },
                      {
                        name: `Trivy (${meta.scanners.trivy_mode})`,
                        ok: Boolean(meta.scanners.trivy),
                        detail: meta.scanners.trivy
                          ? 'Available on backend host.'
                          : 'Not installed (reported as not_run).',
                      },
                      {
                        name: 'OSV-Scanner',
                        ok: Boolean(meta.scanners.osv_scanner),
                        detail: meta.scanners.osv_scanner
                          ? 'Installed on backend host.'
                          : 'Not installed (reported as not_run).',
                      },
                    ]
                  : []),
              ].map((item) => (
                <div className="check" key={item.name}>
                  <div className="check-main">
                    <StatusDot tone={item.ok ? 'good' : 'muted'} />
                    <div>
                      <div className="check-name">{item.name}</div>
                      <div className="check-detail">{item.detail}</div>
                    </div>
                  </div>
                  <Badge tone={item.ok ? 'good' : 'muted'}>{item.ok ? 'on' : 'off'}</Badge>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Build and isolation checks"
          actions={
            <Badge tone={activeRun ? 'accent' : activeProjectId ? 'info' : 'muted'}>
              {activeRun ? 'scan run ready' : activeProjectId ? 'project ready' : 'no project'}
            </Badge>
          }
        >
          <p className="panel-note">
            Run local safety scanners against the active project or execute tenant isolation and database rule checks.
          </p>
          <div className="actions wrap" style={{ marginBottom: 12 }}>
            <Button
              size="sm"
              variant="subtle"
              onClick={() => void runIsolation()}
              loading={busy === 'isolation'}
            >
              Check data separation
            </Button>
            <Button size="sm" variant="subtle" onClick={() => void runRls()} loading={busy === 'rls'}>
              Check database rules
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void (activeRun ? runScan() : runSecurityInspection())}
              loading={busy === 'scan'}
              disabled={!activeProjectId}
            >
              Run safety scan (local rules)
            </Button>
            <Button
              size="sm"
              variant="subtle"
              onClick={async () => {
                if (!token || !activeRun) return;
                setScanJobMsg(null);
                try {
                  const j = await api.startScanJob(token, activeRun.id, 'workspace');
                  setScanJob(j);
                } catch (e: unknown) {
                  setScanJobMsg(errorMessage(e));
                }
              }}
              disabled={!activeRun || !token}
            >
              Run as background job
            </Button>
            {scanJob?.id && !['completed', 'failed', 'cancelled'].includes(scanJob.status) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (!token || !scanJob?.id) return;
                  try {
                    setScanJob(await api.cancelScanJob(token, scanJob.id));
                  } catch (e: unknown) {
                    setScanJobMsg(errorMessage(e));
                  }
                }}
              >
                Cancel job
              </Button>
            )}
            {scanJob?.id && ['failed', 'cancelled', 'completed'].includes(scanJob.status) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (!token || !scanJob?.id) return;
                  try {
                    setScanJob(await api.retryScanJob(token, scanJob.id));
                  } catch (e: unknown) {
                    setScanJobMsg(errorMessage(e));
                  }
                }}
              >
                Retry job
              </Button>
            )}
          </div>

          {!activeProjectId && (
            <div className="banner dim">
              <p>Import or select a repository to unlock security scanning.</p>
            </div>
          )}

          {scanJob && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Scan job (async)</h3>
              <p className="muted small">
                Job: <span className="mono">{String(scanJob.id).slice(0, 8)}</span> · Status:{' '}
                <Badge
                  tone={
                    scanJob.status === 'completed'
                      ? 'good'
                      : scanJob.status === 'failed'
                        ? 'bad'
                        : scanJob.status === 'cancelled'
                          ? 'muted'
                          : 'warn'
                  }
                >
                  {scanJob.status}
                </Badge>{' '}
                {scanJob.durable === false && <Badge tone="warn">not durable</Badge>}
              </p>
              {scanJob.error && <p className="muted small">Error: {scanJob.error}</p>}
              {scanJob.result && (
                <p className="muted small">
                  Result: findings {scanJob.result.findings ?? '?'} · status {String(scanJob.result.status ?? '')}
                </p>
              )}
              {scanJobMsg && <p className="muted small">{scanJobMsg}</p>}
            </div>
          )}

          {isolation && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Data separation result</h3>
              <p>
                <Badge tone={isolation.passed ? 'good' : 'bad'}>{isolation.passed ? 'PASS' : 'FAIL'}</Badge>{' '}
                checked {isolation.tables_checked} tables across {isolation.tenants_checked} tenants (
                {isolation.rows_visible} rows visible)
                {isolation.simulated && <Badge tone="warn">simulated</Badge>}
              </p>
            </div>
          )}

          {rls && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Database rules result</h3>
              <p>
                <Badge tone={rls.passed ? 'good' : 'warn'}>{rls.passed ? 'PASS' : 'CHECK'}</Badge>{' '}
                {rls.tables_checked} tables checked
                {rls.violations?.length ? `, ${rls.violations.length} issues` : ''}
                {rls.simulated && <Badge tone="warn">simulated</Badge>}
              </p>
            </div>
          )}

          {scan && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Last scan</h3>
              <p>
                <Badge tone={(scan.findings ?? 0) === 0 ? 'neutral' : 'warn'}>
                  {scan.findings ?? 0} issues
                </Badge>{' '}
                finished in {formatMs(scan.duration_ms)}{' '}
                <Badge tone={scan.simulated ? 'warn' : 'good'}>
                  {scan.simulated ? 'local rules (demo-labeled)' : 'local scan evidence'}
                </Badge>
                {scan.blocked && <Badge tone="bad">blocked</Badge>}
              </p>
              {Array.isArray((scan as any).scanners) && (
                <div className="check-list" style={{ marginTop: 10 }}>
                  {((scan as any).scanners as any[]).map((s: any) => (
                    <div className="check" key={String(s.name)}>
                      <div className="check-main">
                        <StatusDot tone={s.status === 'ran' ? 'good' : 'muted'} />
                        <div>
                          <div className="check-name">{String(s.name)}</div>
                          <div className="check-detail">{String(s.reason || s.mode || s.status || '')}</div>
                        </div>
                      </div>
                      <Badge tone={s.status === 'ran' ? 'good' : 'muted'}>
                        {s.status === 'ran'
                          ? 'ran (local)'
                          : String(s.status ?? 'unreported').replaceAll('_', ' ')}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
