'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  FolderGit2,
  Package,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  api,
  downloadAuthorizedFile,
  errorMessage,
} from '../../lib/api';
import type { ViewKey } from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  Panel,
  StatusDot,
  formatBytes,
  formatDate,
  severityTone,
  toneForStatus,
} from '../ui';

export function ReportsView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    token,
    activeProject,
    activeProjectId,
    activeRun,
    runs,
    intelligence,
    sbom,
    findings,
    loadSbom,
    downloadBundle,
    openCodeFile,
    runSecurityInspection,
    busy,
  } = useWorkspace();

  const [scans, setScans] = useState<Array<Record<string, unknown>>>([]);
  const [sbomBusy, setSbomBusy] = useState(false);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  const handleAuthorizedDownload = async (label: string, path: string, filename: string) => {
    setExportBusy(label);
    setExportErr(null);
    try {
      await downloadAuthorizedFile(token, path, filename);
    } catch (e: unknown) {
      setExportErr(errorMessage(e));
    } finally {
      setExportBusy(null);
    }
  };

  useEffect(() => {
    if (!token || !activeRun?.id) {
      setScans([]);
      return;
    }
    void api
      .getScanHistory(token, activeRun.id)
      .then((data) => setScans(data as Array<Record<string, unknown>>))
      .catch(() => setScans([]));
  }, [activeRun?.id, token]);

  const handleLoadSbom = async () => {
    setSbomBusy(true);
    await loadSbom();
    setSbomBusy(false);
  };

  if (!activeProjectId) {
    return (
      <div className="mx-auto max-w-3xl py-10">
        <Empty
          title="Import or select a project to view reports"
          action={
            <Button variant="primary" onClick={() => onNavigate('projects')}>
              <FolderGit2 className="h-4 w-4" />
              <span>Import or select project</span>
            </Button>
          }
        >
          Select or import a project to view architecture metrics, API inventories, SBOM components, and exportable reports.
        </Empty>
      </div>
    );
  }

  return (
    <div className="atelier-reports mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--accent)]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
              Reports
            </p>
          </div>
          <h1 className="atlas-panel-title mt-1.5 break-words text-[clamp(23px,3.2vw,38px)] font-semibold leading-tight text-[var(--text-primary)]">
            {activeProject?.name} — Engineering Report
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Evidence-backed summary of indexed modules, API routes, data models, dependencies, and security exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRun?.id ? (
            <>
              <Button
                size="sm"
                variant="subtle"
                loading={exportBusy === 'html'}
                onClick={() =>
                  void handleAuthorizedDownload(
                    'html',
                    `/runs/${activeRun.id}/report?format=html`,
                    `reporx-report-${activeRun.id.slice(0, 8)}.html`,
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                <span>HTML Report</span>
              </Button>
              <Button
                size="sm"
                variant="subtle"
                loading={exportBusy === 'json'}
                onClick={() =>
                  void handleAuthorizedDownload(
                    'json',
                    `/runs/${activeRun.id}/report?format=json`,
                    `reporx-report-${activeRun.id.slice(0, 8)}.json`,
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON Report</span>
              </Button>
              <Button
                size="sm"
                variant="subtle"
                loading={exportBusy === 'pdf'}
                title="Requires reportlab on server (returns 503 if unconfigured)"
                onClick={() =>
                  void handleAuthorizedDownload(
                    'pdf',
                    `/runs/${activeRun.id}/report?format=pdf`,
                    `reporx-report-${activeRun.id.slice(0, 8)}.pdf`,
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </Button>
              <Button
                size="sm"
                variant="subtle"
                loading={exportBusy === 'sarif'}
                onClick={() =>
                  void handleAuthorizedDownload(
                    'sarif',
                    `/runs/${activeRun.id}/security/findings/export?format=sarif`,
                    `reporx-findings-${activeRun.id.slice(0, 8)}.sarif.json`,
                  )
                }
              >
                <span>SARIF</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => void downloadBundle()}
                loading={busy === 'bundle'}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Proof Bundle ZIP</span>
              </Button>
            </>
          ) : activeProjectId ? (
            <Button
              size="sm"
              variant="primary"
              loading={busy === 'scan'}
              onClick={() => void runSecurityInspection()}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Run Scan &amp; Unlock Exports</span>
            </Button>
          ) : (
            <Badge tone="muted">Import a project to unlock exports</Badge>
          )}
        </div>
      </div>

      {exportErr && <div className="inline-error">{exportErr}</div>}

      {/* Overview Metrics */}
      <div className="atelier-report-index grid grid-cols-2 sm:grid-cols-4">
        {[
          { label: 'Indexed Files', value: String(intelligence?.files ?? 0), sub: intelligence?.total_bytes ? formatBytes(intelligence.total_bytes) : 'static index' },
          { label: 'Graph Nodes', value: String(intelligence?.graph?.nodes?.length ?? 0), sub: `${intelligence?.graph?.edges?.length ?? 0} relationships` },
          { label: 'API Routes', value: String(intelligence?.routes?.length ?? 0), sub: `${intelligence?.models?.length ?? 0} data models` },
          { label: 'Security Findings', value: String(findings.length), sub: `${scans.length} scan snapshot(s)` },
        ].map((item) => (
          <div
            key={item.label}
            className="atelier-report-metric px-3 py-4"
          >
            <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
              {item.label}
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-[var(--text-primary)]">
              {item.value}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {item.sub}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Languages & Frameworks">
          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-2 font-mono text-[11px] text-[var(--text-muted)]">Languages</div>
              <div className="flex flex-wrap gap-1.5">
                {(intelligence?.languages ?? []).length > 0 ? (
                  intelligence!.languages.map((l) => (
                    <Badge key={l} tone="accent">
                      {l}
                    </Badge>
                  ))
                ) : (
                  <span className="text-[var(--text-muted)]">None indexed yet</span>
                )}
              </div>
            </div>
            <div>
              <div className="mb-2 font-mono text-[11px] text-[var(--text-muted)]">
                Detected Frameworks
              </div>
              <div className="space-y-1.5">
                {(intelligence?.frameworks ?? []).length > 0 ? (
                  intelligence!.frameworks.map((fw) => (
                    <div
                      key={fw.name}
                      className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2"
                    >
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {fw.name}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {fw.evidence} ({fw.confidence})
                      </span>
                    </div>
                  ))
                ) : (
                  <span className="text-[var(--text-muted)]">No framework hints matched</span>
                )}
              </div>
            </div>
          </div>
        </Panel>

        <Panel
          title="Dependency & SBOM Summary"
          actions={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="subtle" onClick={() => void handleLoadSbom()} loading={sbomBusy}>
                <Package className="h-3.5 w-3.5" />
                <span>{sbom ? 'Refresh SBOM' : 'Generate SBOM'}</span>
              </Button>
              {activeProjectId && (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={exportBusy === 'sbom'}
                  onClick={() =>
                    void handleAuthorizedDownload(
                      'sbom',
                      `/projects/${activeProjectId}/sbom`,
                      `reporx-sbom-${activeProjectId.slice(0, 8)}.json`,
                    )
                  }
                >
                  JSON
                </Button>
              )}
            </div>
          }
        >
          {sbom ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">
                  {sbom.format} {sbom.spec_version} · {sbom.component_count} components
                </span>
                <Badge tone="good">Manifest-based</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(sbom.components ?? []).slice(0, 20).map((c) => (
                  <span
                    key={`${c.name}-${c.version}`}
                    className="rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]"
                  >
                    {c.name}
                    {c.version ? `@${c.version}` : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Click <strong>Generate SBOM</strong> to extract dependencies from imported manifests.
            </p>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="API Inventory" actions={<Badge tone="info">{intelligence?.routes?.length ?? 0}</Badge>}>
          {(intelligence?.routes?.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No routes detected in static scan.</p>
          ) : (
            <div className="table-wrap max-h-[300px]">
              <table className="table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Path</th>
                    <th>Source File</th>
                  </tr>
                </thead>
                <tbody>
                  {intelligence!.routes.slice(0, 40).map((r, i) => (
                    <tr key={`${r.method}-${r.path}-${i}`}>
                      <td>
                        <Badge tone="info">{r.method || 'ANY'}</Badge>
                      </td>
                      <td className="mono text-xs text-[var(--text-primary)]">{r.path}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            openCodeFile(r.file, r.line ?? null);
                            onNavigate('code_explorer');
                          }}
                          className="mono text-xs text-[var(--accent)] hover:underline"
                        >
                          {r.file}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Data Models" actions={<Badge tone="neutral">{intelligence?.models?.length ?? 0}</Badge>}>
          {(intelligence?.models?.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No ORM or schema models detected.</p>
          ) : (
            <div className="max-h-[300px] space-y-2 overflow-y-auto">
              {intelligence!.models.slice(0, 30).map((m, i) => (
                <div
                  key={`${m.name}-${i}`}
                  className="flex items-center justify-between gap-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-[var(--text-primary)]">{m.name}</div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">{m.kind}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      openCodeFile(m.file, m.line ?? null);
                      onNavigate('code_explorer');
                    }}
                    className="mono text-[11px] text-[var(--accent)] hover:underline"
                  >
                    {m.file}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel
          title="Security Findings"
          actions={
            <div className="flex items-center gap-2">
              {findings.length === 0 && activeProjectId && (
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
              <Button size="sm" variant="subtle" onClick={() => onNavigate('security')}>
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Security View</span>
              </Button>
            </div>
          }
        >
          {findings.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No findings recorded for the active run.
            </p>
          ) : (
            <div className="space-y-2">
              {findings.slice(0, 12).map((f) => (
                <div
                  key={f.id}
                  className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={severityTone(f.severity)}>{f.severity}</Badge>
                    <span className="mono text-[11px] text-[var(--text-muted)]">{f.rule}</span>
                  </div>
                  <p className="mt-1.5 text-[var(--text-primary)]">{f.message}</p>
                  {f.file && (
                    <button
                      type="button"
                      onClick={() => {
                        openCodeFile(f.file!, f.line ?? null);
                        onNavigate('code_explorer');
                      }}
                      className="mt-1 mono text-[11px] text-[var(--accent)] hover:underline"
                    >
                      {f.file}
                      {f.line ? `:${f.line}` : ''}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Run History">
          {runs.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No inspection runs recorded yet. Running a security scan creates one automatically.
            </p>
          ) : (
            <div className="space-y-2">
              {runs.slice(0, 10).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <StatusDot tone={toneForStatus(r.status)} />
                    <span className="mono text-[var(--text-primary)]">{r.id.slice(0, 8)}</span>
                    <Badge tone={toneForStatus(r.status)}>{r.status}</Badge>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {formatDate(r.started_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Analysis Limitations">
        <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
          {(intelligence?.limitations?.length
            ? intelligence.limitations
            : [
                'Static extraction uses Python AST and regex/path heuristics; dynamic runtime bindings may be omitted or marked inferred.',
                'External scanners (Semgrep, Gitleaks, Trivy, OSV) and OpenTelemetry traces are reported only when configured and executed.',
              ]
          ).map((lim) => (
            <li key={lim} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warn)]" />
              <span>{lim}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
