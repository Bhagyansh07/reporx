'use client';

import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import { api, downloadAuthorizedFile, errorMessage } from '../lib/api';
import type { ViewKey } from '../lib/types';
import {
  Badge,
  Button,
  Empty,
  Panel,
  StatusDot,
  ViewHead,
  formatDate,
  formatMs,
  severityTone,
} from './ui';

export default function SecurityView({
  embedded = false, onNavigate,
}: { embedded?: boolean; onNavigate?: (view: ViewKey) => void }) {
  const {
    meta,
    policy,
    imports,
    intelligence,
    openCodeFile,
    isolation,
    rls,
    findings,
    scan,
    activeRun,
    token,
    busy,
    loadPolicy,
    runIsolation,
    runRls,
    runScan,
    loadFindings,
    updateFindingStatus,
    guidedFix,
  } = useWorkspace();
  const [scanJob, setScanJob] = useState<any>(null);
  const [scanJobMsg, setScanJobMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [fixPrMsg, setFixPrMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!token || !scanJob?.id) return;
    if (['completed','failed','cancelled'].includes(scanJob.status)) return;
    const t = setInterval(async () => {
      try { const j = await api.getScanJob(token, scanJob.id); setScanJob(j); if (j.status === 'completed') void loadFindings(); } catch (e:any) { setScanJobMsg(String(e?.message||e)); }
    }, 1500);
    return () => clearInterval(t);
  }, [token, scanJob?.id, scanJob?.status]);

  const [fixPlan, setFixPlan] = useState<any>(null);
  const counts = useMemo(() => {
    const base: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const finding of findings) base[finding.severity] = (base[finding.severity] ?? 0) + 1;
    return base;
  }, [findings]);

  const indexedPaths = new Set(intelligence?.codebase_map?.files ?? []);
  const currentImport = imports.find((entry) => entry.id === intelligence?.import_id) ?? imports[0];

  return (
    <div className={embedded ? 'view embedded atelier-security' : 'view atelier-security'}>
      {!embedded && (
        <ViewHead
          code="Inspection"
          title="Security & Quality"
          description="Review repository intake findings, build scanners, and finding status."
          aside={
            <>
              {onNavigate && <Button size="sm" variant="subtle" onClick={() => onNavigate("history")}>Scan history</Button>}
              <Button size="sm" variant="subtle" onClick={() => void loadPolicy()} loading={busy === 'policy'}>
                Refresh
              </Button>
              <Button size="sm" variant="primary" onClick={() => void loadFindings()} loading={busy === 'findings'}>
                Load issues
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
        <Panel title="Repository intake" actions={currentImport && (
          <Badge tone={currentImport.status === 'quarantined' ? 'warn' : 'neutral'}>{currentImport.status}</Badge>
        )}>
          {currentImport ? (
            <dl className="atlas-security-summary">
              <div><dt>Source</dt><dd>{currentImport.source ?? currentImport.kind}</dd></div>
              <div><dt>Potential secret matches</dt><dd>{currentImport.secret_findings}</dd></div>
              <div><dt>Taint pattern matches</dt><dd>{currentImport.taint_findings}</dd></div>
              <div><dt>Build scanner results</dt><dd>{scan ? scan.status : 'No results loaded'}</dd></div>
            </dl>
          ) : <p className="panel-note">Import a repository to see its intake findings.</p>}
        </Panel>
      )}
      <Panel
        title="Issues found"
        actions={
          <div className="actions">
            {findings.length > 0 && <><Badge tone={counts.critical + counts.high > 0 ? 'bad' : 'muted'}>{counts.critical + counts.high} important</Badge>
            <Badge tone={counts.medium > 0 ? 'warn' : 'muted'}>{counts.medium} medium</Badge>
            <Badge tone="muted">{counts.low + counts.info} low/info</Badge></>}
            {activeRun && (
              <>
                <Button size="sm" variant="subtle" onClick={() => { setExportMsg(null); void downloadAuthorizedFile(token, `/runs/${activeRun.id}/security/findings/export?format=json`, `findings-${activeRun.id.slice(0, 8)}.json`).catch((e: unknown) => setExportMsg(errorMessage(e))); }}>Export JSON</Button>
                <Button size="sm" variant="subtle" onClick={() => { setExportMsg(null); void downloadAuthorizedFile(token, `/runs/${activeRun.id}/security/findings/export?format=sarif`, `findings-${activeRun.id.slice(0, 8)}.sarif.json`).catch((e: unknown) => setExportMsg(errorMessage(e))); }}>Export SARIF</Button>
                <Button size="sm" variant="subtle" onClick={() => { setExportMsg(null); void downloadAuthorizedFile(token, `/runs/${activeRun.id}/report?format=html`, `report-${activeRun.id.slice(0, 8)}.html`).catch((e: unknown) => setExportMsg(errorMessage(e))); }}>Report HTML</Button>
                <Button size="sm" variant="subtle" onClick={() => { setExportMsg(null); void downloadAuthorizedFile(token, `/runs/${activeRun.id}/report?format=pdf`, `report-${activeRun.id.slice(0, 8)}.pdf`).catch((e: unknown) => setExportMsg(errorMessage(e))); }}>Report PDF</Button>
              </>
            )}
          </div>
        }
      >
        {exportMsg && <p className="inline-error" style={{ marginBottom: 12 }}>{exportMsg}</p>}
        {findings.length === 0 ? (
          <Empty title="No issues loaded">Run a scan or click Load issues.</Empty>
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
                {findings.map((finding) => (
                  <tr key={finding.id}>
                    <td><Badge tone={severityTone(finding.severity)}>{finding.severity}</Badge></td>
                    <td>
                      <div className="cell-title">
                        <span className="name">{finding.rule || finding.scanner || 'Issue'}</span>
                        <span className="cell-sub">{finding.message}</span>
                      </div>
                    </td>
                    <td className="mono dim">
                      {onNavigate && finding.file && indexedPaths.has(finding.file) ? (
                        <button type="button" className="text-[var(--accent)] hover:underline" onClick={() => {
                          openCodeFile(finding.file!, finding.line);
                          onNavigate('code_explorer');
                        }}>
                          {finding.file}{finding.line ? `:${finding.line}` : ''}
                        </button>
                      ) : (
                        <span>{finding.file ?? finding.scanner ?? 'app'}{finding.file && finding.line ? `:${finding.line}` : ''}</span>
                      )}
                    </td>
                    <td><Badge tone={finding.status==='resolved'?'good':finding.status==='false_positive'?'muted':'warn'}>{finding.status || 'open'}</Badge></td>
                    <td className="actions">
                      <Button size="sm" variant="subtle" onClick={() => void updateFindingStatus(finding.id, finding.status==='resolved'?'open':'resolved')}>{finding.status==='resolved'?'Reopen':'Resolve'}</Button>
                      <Button size="sm" variant="ghost" onClick={() => void updateFindingStatus(finding.id, 'false_positive')}>False positive</Button>
                      <Button size="sm" variant="ghost" onClick={async () => { const p = await guidedFix(finding.id); if (p) setFixPlan(p); }}>Guided fix plan</Button>
                      <Button size="sm" variant="ghost" onClick={async () => { const p = await guidedFix(finding.id, { apply: true }); if (p) setFixPlan(p); }}>Apply in isolated copy</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta?.version && <p className="meta-line" style={{ marginTop: 12 }}>App version {meta.version}</p>}
      </Panel>



      <div className="grid-two">
        <Panel title="Policy configuration" actions={<Badge tone="neutral">status</Badge>}>
          <p className="panel-note">Configured policy applies to build checks. Scanner results report whether each scanner ran.</p>
          {!policy ? (
            <Empty title="No safety info yet">Click Refresh to load it.</Empty>
          ) : (
            <div className="check-list">
              {[
                { name: 'Egress allowlist', ok: (policy.egress_allowlist?.length ?? 0) > 0, detail: (policy.egress_allowlist?.length ?? 0) > 0 ? `${policy.egress_allowlist.length} allowed destinations configured.` : 'No allowlist configured (demo/default).' },
                { name: 'Scan policy', ok: !!policy.scan_policy && Object.keys(policy.scan_policy).length > 0, detail: 'Rules that control safety scans.' },
                { name: 'Approval rules', ok: !!policy.approval_rules && Object.keys(policy.approval_rules).length > 0, detail: 'Rules for actions that need approval.' },
                { name: 'Audit record', ok: true, detail: 'Build actions are recorded.' },
                ...(meta?.scanners
                  ? [
                      { name: 'Gitleaks binary', ok: Boolean(meta.scanners.gitleaks), detail: meta.scanners.gitleaks ? 'Installed on backend host.' : 'Not installed (reported as not_run).' },
                      { name: 'Semgrep binary', ok: Boolean(meta.scanners.semgrep), detail: meta.scanners.semgrep ? 'Installed on backend host.' : 'Not installed (reported as not_run).' },
                      { name: `Trivy (${meta.scanners.trivy_mode})`, ok: Boolean(meta.scanners.trivy), detail: meta.scanners.trivy ? 'Available on backend host.' : 'Not installed (reported as not_run).' },
                      { name: 'OSV-Scanner', ok: Boolean(meta.scanners.osv_scanner), detail: meta.scanners.osv_scanner ? 'Installed on backend host.' : 'Not installed (reported as not_run).' },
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

        <Panel title="Build and isolation checks" actions={<Badge tone={activeRun ? 'accent' : 'muted'}>{activeRun ? 'build selected' : 'no build'}</Badge>}>
          <p className="panel-note">Build scanners require a selected build. Isolation checks can run independently.</p>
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
              onClick={() => void runScan()}
              loading={busy === 'scan'}
              disabled={!activeRun}
            >
              Run safety scan (local rules)
            </Button>
            <Button
              size="sm"
              variant="subtle"
              onClick={async () => {
                if (!token || !activeRun) return;
                setScanJobMsg(null);
                try { const j = await api.startScanJob(token, activeRun.id, 'workspace'); setScanJob(j); }
                catch (e:any) { setScanJobMsg(String(e?.message||e)); }
              }}
              disabled={!activeRun || !token}
            >
              Run as background job
            </Button>
            {scanJob?.id && !['completed','failed','cancelled'].includes(scanJob.status) && (
              <Button size="sm" variant="ghost" onClick={async ()=>{ if(!token||!scanJob?.id) return; try{ setScanJob(await api.cancelScanJob(token, scanJob.id)); } catch(e:any){ setScanJobMsg(String(e?.message||e)); } }}>Cancel job</Button>
            )}
            {scanJob?.id && ['failed','cancelled','completed'].includes(scanJob.status) && (
              <Button size="sm" variant="ghost" onClick={async ()=>{ if(!token||!scanJob?.id) return; try{ setScanJob(await api.retryScanJob(token, scanJob.id)); } catch(e:any){ setScanJobMsg(String(e?.message||e)); } }}>Retry job</Button>
            )}
          </div>

          {!activeRun && <div className="banner dim"><p>Run a build first to enable build-specific checks.</p></div>}
          {scanJob && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Scan job (async)</h3>
              <p className="muted small">Job: <span className="mono">{String(scanJob.id).slice(0,8)}</span> · Status: <Badge tone={scanJob.status==='completed'?'good':scanJob.status==='failed'?'bad':scanJob.status==='cancelled'?'muted':'warn'}>{scanJob.status}</Badge> {scanJob.durable === false && <Badge tone="warn">not durable</Badge>}</p>
              {scanJob.error && <p className="muted small">Error: {scanJob.error}</p>}
              {scanJob.result && <p className="muted small">Result: findings {scanJob.result.findings ?? '?'} · status {String(scanJob.result.status ?? '')}</p>}
              {scanJobMsg && <p className="muted small">{scanJobMsg}</p>}
            </div>
          )}

          {isolation && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Data separation result</h3>
              <p>
                <Badge tone={isolation.passed ? 'good' : 'bad'}>{isolation.passed ? 'PASS' : 'FAIL'}</Badge>{' '}
                checked {isolation.tables_checked} tables across {isolation.tenants_checked} tenants ({isolation.rows_visible} rows visible)
                {isolation.simulated && <Badge tone="warn">simulated</Badge>}
              </p>
            </div>
          )}

          {rls && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Database rules result</h3>
              <p>
                <Badge tone={rls.passed ? 'good' : 'warn'}>{rls.passed ? 'PASS' : 'CHECK'}</Badge>{' '}
                {rls.tables_checked} tables checked{rls.violations?.length ? `, ${rls.violations.length} issues` : ''}
                {rls.simulated && <Badge tone="warn">simulated</Badge>}
              </p>
            </div>
          )}

          {scan && (
            <div className="subpanel" style={{ marginTop: 12 }}>
              <h3>Last scan</h3>
              <p>
                <Badge tone={(scan.findings ?? 0) === 0 ? "neutral" : "warn"}>{scan.findings ?? 0} issues</Badge>{' '}
                finished in {formatMs(scan.duration_ms)}
                <Badge tone={scan.simulated ? 'warn' : 'good'}>{scan.simulated ? 'local rules (demo-labeled)' : 'local scan evidence'}</Badge>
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
                      <Badge tone={s.status === "ran" ? "good" : "muted"}>{s.status === "ran" ? "ran (local)" : String(s.status ?? "unreported").replaceAll("_", " ")}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Guided Fix plan / evidence">
        <p className="muted small">Guided Fix generates a reviewable diff plan from real imported source. &quot;Apply in isolated copy&quot; applies only to a temporary copy (original import is never mutated) and performs static rescanning (<code className="mono">tests_ran=false</code>: uploaded repo tests are not executed directly on host). Hosted edge deployments restrict <code className="mono">/guided-fix</code>; use Fix Prompts when hosted.</p>
        {fixPlan ? <pre className="code-block" style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(fixPlan, null, 2)}</pre> : <p className="muted">No guided fix plan generated yet.</p>}
        {fixPlan?.applied && fixPlan?.patched_content && (
          <div style={{marginTop:10}}>
            <p className="muted small">Patched content is from the isolated copy (evidence). Copy it manually, or create a GitHub PR explicitly (requires configured token + repo permissions). Original import is never mutated.</p>
            <div className="actions" style={{marginBottom:8}}>
              <Button size="sm" variant="subtle" onClick={() => { void navigator.clipboard.writeText(String(fixPlan.patched_content)); }}>Copy patched content</Button>
            </div>
            <details>
              <summary className="muted small" style={{cursor:'pointer'}}>Create GitHub PR (explicit, permission-gated)</summary>
              <div style={{display:'grid', gap:8, marginTop:8}}>
                <input className="input" placeholder="https://github.com/owner/repo" id="fixpr-repo" />
                <div style={{display:'grid', gap:8, gridTemplateColumns:'1fr 1fr'}}>
                  <input className="input" placeholder="base branch (e.g. main)" id="fixpr-base" defaultValue="main" />
                  <input className="input" placeholder="new branch (e.g. reporx/fix-issue)" id="fixpr-branch" />
                </div>
                <input className="input" placeholder="Commit message" id="fixpr-commit" defaultValue={`Fix: ${fixPlan?.rule || 'security finding'}`} />
                <input className="input" placeholder="PR title" id="fixpr-title" defaultValue={`RepoRx guided fix: ${fixPlan?.rule || 'security finding'}`} />
                <Button size="sm" variant="primary" onClick={async () => {
                  if (!token) return;
                  const repo_url = (document.getElementById('fixpr-repo') as HTMLInputElement)?.value;
                  const base_branch = (document.getElementById('fixpr-base') as HTMLInputElement)?.value;
                  const new_branch = (document.getElementById('fixpr-branch') as HTMLInputElement)?.value;
                  const commit_message = (document.getElementById('fixpr-commit') as HTMLInputElement)?.value;
                  const pr_title = (document.getElementById('fixpr-title') as HTMLInputElement)?.value;
                  const file_path = String(fixPlan?.file || '');
                  if (!repo_url || !base_branch || !new_branch || !file_path) { setFixPrMsg('Missing repo/base/new branch/file path.'); return; }
                  setFixPrMsg(null);
                  try {
                    const res = await api.createGithubFixPr(token, { repo_url, base_branch, new_branch, file_path, file_content: String(fixPlan.patched_content), commit_message, pr_title, pr_body: 'Created by RepoRx guided fix (explicit user action). Review before merge.' });
                    setFixPlan((p:any)=>({...(p||{}), github_pr: res}));
                  } catch (e:any) { setFixPlan((p:any)=>({...(p||{}), github_pr: { status:'error', message: String(e?.message||e) }})); }
                }}>Create PR via GitHub API</Button>
                {fixPrMsg && <p className="inline-error">{fixPrMsg}</p>}
                <p className="muted small">Uses GitHub token permissions. If not configured/permitted, the API returns an honest error.</p>
              </div>
            </details>
          </div>
        )}
      </Panel>
    </div>
  );
}
