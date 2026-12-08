'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GitPullRequest,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { ViewKey } from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import { Badge, Button, Empty, Panel, severityTone, toneForStatus } from '../ui';

interface PrChangedFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
}

interface PrFinding {
  severity: string;
  rule: string;
  file: string;
  patch_line?: number;
  message: string;
  evidence?: string;
}

interface PrAnalyzeResponse {
  configured?: boolean;
  status?: string;
  message?: string;
  simulated?: boolean;
  pr?: {
    repo?: string;
    pr_number?: number;
    title?: string;
    state?: string;
    base?: string;
    head?: string;
    user?: string;
    changed_files?: PrChangedFile[];
    changed_files_count?: number;
    additions?: number;
    deletions?: number;
    html_url?: string;
  };
  analysis?: {
    status: string;
    summary: { critical: number; high: number; medium: number; low: number; total: number };
    merge_guard: { recommendation: string; reason: string; simulated: boolean; scope: string };
    findings: PrFinding[];
  };
  check_run?: {
    configured?: boolean;
    status?: string;
    html_url?: string;
    message?: string;
  };
}

export function MergeGuardView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const { token, intelligence, openCodeFile } = useWorkspace();

  const [ghStatus, setGhStatus] = useState<{
    configured?: boolean;
    message?: string;
    features?: Record<string, boolean>;
  } | null>(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [prNumber, setPrNumber] = useState('1');
  const [postCheckRun, setPostCheckRun] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<PrAnalyzeResponse | null>(null);

  useEffect(() => {
    void api
      .githubStatus()
      .then((res) => setGhStatus(res as typeof ghStatus))
      .catch(() => setGhStatus(null));
  }, []);

  const analyzePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setErr('Authentication session required before analyzing a pull request.');
      return;
    }
    if (!repoUrl.trim()) {
      setErr('Enter a GitHub repository URL.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const data = (await api.analyzeGithubPr(token, {
        repo_url: repoUrl.trim(),
        pr_number: Math.max(1, Number(prNumber) || 1),
        post_check_run: postCheckRun,
      })) as PrAnalyzeResponse;
      setResult(data);
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const affectedNodes = useMemo(() => {
    const changed = result?.pr?.changed_files ?? [];
    if (!changed.length || !intelligence?.graph?.nodes?.length) return [];
    const changedSet = new Set(changed.map((c) => c.filename.replace(/\\/g, '/')));
    return intelligence.graph.nodes.filter((n) => {
      const f = (n.file || n.path || '').replace(/\\/g, '/');
      return f && changedSet.has(f);
    });
  }, [intelligence?.graph?.nodes, result?.pr?.changed_files]);

  const rec = result?.analysis?.merge_guard?.recommendation;

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GitPullRequest className="h-4 w-4 text-[var(--accent)]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
              Merge Guard
            </p>
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
            Pull Request Risk &amp; Diff Intelligence
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Analyze GitHub pull request diffs for secrets, dangerous execution calls, and SQL/path risks using real GitHub API fetches.
          </p>
        </div>

        <Badge tone={ghStatus?.configured ? 'good' : 'warn'}>
          {ghStatus?.configured ? 'GITHUB_TOKEN configured' : 'GITHUB_TOKEN not configured'}
        </Badge>
      </div>

      {ghStatus && !ghStatus.configured && (
        <div className="flex items-start gap-2.5 rounded-[8px] border border-[rgba(215,169,95,0.35)] bg-[var(--warn-soft)] p-3.5 text-xs text-[var(--text-primary)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" />
          <div>
            <strong>GitHub token unavailable:</strong> {ghStatus.message}{' '}
            Merge Guard does not fabricate PR verdicts without real GitHub diff access.
          </div>
        </div>
      )}

      <Panel title="Analyze Pull Request">
        <form onSubmit={(e) => void analyzePr(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_140px_auto] md:items-end">
            <div className="field">
              <label className="field-label" htmlFor="mg-repo">
                GitHub Repository URL
              </label>
              <input
                id="mg-repo"
                className="input font-mono text-[13px]"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="mg-pr">
                PR Number
              </label>
              <input
                id="mg-pr"
                type="number"
                min={1}
                className="input font-mono text-[13px]"
                value={prNumber}
                onChange={(e) => setPrNumber(e.target.value)}
              />
            </div>

            <Button type="submit" variant="primary" loading={busy} disabled={!repoUrl.trim()}>
              <GitPullRequest className="h-4 w-4" />
              <span>Analyze PR</span>
            </Button>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={postCheckRun}
              onChange={(e) => setPostCheckRun(e.target.checked)}
            />
            <span>
              Attempt to post GitHub Check Run (requires token with <code className="mono">checks:write</code> permission)
            </span>
          </label>

          {err && <p className="inline-error">{err}</p>}
        </form>
      </Panel>

      {result && result.configured === false && (
        <Panel title="GitHub Integration Unavailable">
          <p className="text-xs text-[var(--text-secondary)]">
            {result.message || 'GITHUB_TOKEN is not configured on the backend server.'}
          </p>
        </Panel>
      )}

      {result?.analysis && result.pr && (
        <div className="space-y-5">
          {/* Verdict Summary */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
            <Panel
              title={`PR #${result.pr.pr_number}: ${result.pr.title ?? 'Pull Request'}`}
              actions={
                <Badge tone={toneForStatus(rec ?? 'review')}>
                  Recommendation: {String(rec ?? 'unknown').toUpperCase()}
                </Badge>
              }
            >
              <p className="text-sm text-[var(--text-primary)]">
                {result.analysis.merge_guard.reason}
              </p>
              <div className="mt-4 spec-facts">
                <div>
                  <span>Branch</span>
                  <strong className="mono">{result.pr.head} → {result.pr.base}</strong>
                </div>
                <div>
                  <span>Changed Files</span>
                  <strong className="mono">{result.pr.changed_files_count ?? 0}</strong>
                </div>
                <div>
                  <span>Diff Delta</span>
                  <strong className="mono">+{result.pr.additions ?? 0} / -{result.pr.deletions ?? 0}</strong>
                </div>
                <div>
                  <span>Scope</span>
                  <strong className="mono">{result.analysis.merge_guard.scope}</strong>
                </div>
              </div>

              {result.pr.html_url && (
                <div className="mt-4">
                  <a
                    href={result.pr.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-subtle btn-sm"
                  >
                    <span>Open PR on GitHub</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </Panel>

            <Panel title="Risk Summary & Check Run">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">Critical</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[var(--bad)]">
                    {result.analysis.summary.critical}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">High</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[var(--bad)]">
                    {result.analysis.summary.high}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">Medium</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[var(--warn)]">
                    {result.analysis.summary.medium}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="text-[var(--text-muted)]">Low</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                    {result.analysis.summary.low}
                  </div>
                </div>
              </div>

              {result.check_run && (
                <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--text-primary)]">GitHub Check Run</span>
                    <Badge tone={result.check_run.status === 'created' ? 'good' : 'warn'}>
                      {result.check_run.status ?? 'status'}
                    </Badge>
                  </div>
                  {result.check_run.message && (
                    <p className="mt-1 text-[var(--text-secondary)]">{result.check_run.message}</p>
                  )}
                </div>
              )}
            </Panel>
          </div>

          {/* Diff Findings Table */}
          <Panel
            title="Diff Security Findings"
            actions={<Badge tone="neutral">{result.analysis.findings.length} finding(s)</Badge>}
          >
            {result.analysis.findings.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[var(--good)]">
                <CheckCircle2 className="h-4 w-4" />
                <span>No high-risk patterns detected in added diff lines.</span>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>Rule</th>
                      <th>File &amp; Patch Line</th>
                      <th>Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.analysis.findings.map((f, idx) => (
                      <tr key={`${f.rule}-${idx}`}>
                        <td>
                          <Badge tone={severityTone(f.severity)}>{f.severity}</Badge>
                        </td>
                        <td className="mono text-xs text-[var(--text-primary)]">{f.rule}</td>
                        <td className="mono text-xs">
                          {f.file}
                          {f.patch_line ? `:${f.patch_line}` : ''}
                        </td>
                        <td className="mono text-xs text-[var(--text-muted)]">
                          {f.evidence || f.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {/* Changed Files & Affected Components */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel title="Changed Files">
              <div className="table-wrap max-h-[280px]">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Filename</th>
                      <th>Status</th>
                      <th>Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(result.pr.changed_files ?? []).map((cf) => (
                      <tr key={cf.filename}>
                        <td className="mono text-xs text-[var(--text-primary)]">{cf.filename}</td>
                        <td>
                          <Badge tone="neutral">{cf.status}</Badge>
                        </td>
                        <td className="mono text-xs">
                          +{cf.additions} / -{cf.deletions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title="Affected Indexed Components">
              {affectedNodes.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No direct filename overlap with the currently indexed workspace project. Import this repository to cross-reference changed files against System Map nodes.
                </p>
              ) : (
                <div className="space-y-2">
                  {affectedNodes.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                    >
                      <span className="mono font-medium text-[var(--text-primary)]">{n.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (n.file) openCodeFile(n.file, n.line ?? null);
                          onNavigate('code_explorer');
                        }}
                        className="font-mono text-[11px] text-[var(--accent)] hover:underline"
                      >
                        Inspect source
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {!result && (
        <Empty title="Enter a GitHub repository and PR number above">
          Merge Guard fetches real PR diffs through the backend GitHub integration and reports findings, affected components, and Check Run status.
        </Empty>
      )}
    </div>
  );
}
