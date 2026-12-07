'use client';

import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import type { ViewKey } from '../lib/types';
import {
  Badge,
  Button,
  Empty,
  Field,
  Meter,
  Panel,
  StatusDot,
  ViewHead,
  formatCost,
  formatMs,
  formatTime,
  toneForStatus,
} from './ui';

const TEMPLATES = [
  { value: 'web-app', label: 'Web app' },
  { value: 'saas', label: 'SaaS' },
  { value: 'internal', label: 'Internal tool' },
  { value: 'ecommerce', label: 'E-commerce' },
  { value: 'clinic', label: 'Clinic / booking' },
  { value: 'hackathon', label: 'Hackathon demo' },
];

function summaryFromMarkdown(markdown: string): string {
  const lines = markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('|'));
  return lines.slice(0, 3).join(' ').slice(0, 420);
}

function humanRunStatus(status?: string) {
  switch (status) {
    case 'passed': return 'Build finished';
    case 'failed': return 'Build failed';
    case 'running': return 'Build is running';
    case 'queued': return 'Build is queued';
    case 'blocked': return 'Build needs attention';
    case 'cancelled': return 'Build cancelled';
    default: return 'No build yet';
  }
}

function checklistLabel(name: string) {
  const labels: Record<string, string> = {
    'artifact exists': 'App files were created',
    'manifest exists': 'Build manifest was created',
    'health endpoint responds': 'App health check passed',
    'health payload exposes db field': 'App reports database status',
    'health payload exposes env field': 'App reports environment',
    'requested table appears in artifact': 'Requested data is in the app',
    'requested endpoint appears in artifact': 'Requested feature is in the app',
    'tenant isolation rule present': 'Safety rule is included',
  };
  return labels[name] ?? name;
}

export default function BuildView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const ws = useWorkspace();
  const {
    mode,
    spec,
    analyze,
    activeProject,
    activeProjectId,
    activeRun,
    nodes,
    logs,
    proof,
    specChecks,
    busy,
    generateSpec,
    startRun,
    runAction,
    refreshRun,
  } = ws;

  const [brief, setBrief] = useState(
    'A clinic booking app. Patients can book doctor slots, staff can manage appointments, and admins can see invoices and daily reports.'
  );
  const [template, setTemplate] = useState('web-app');
  const [specTab, setSpecTab] = useState<'summary' | 'details'>('summary');
  const [showLogs, setShowLogs] = useState(false);

  useEffect(() => {
    if (!spec) return;
    // keep user's current brief; spec content is shown below
  }, [spec]);

  const briefOk = brief.trim().length >= 10;
  const canRun = mode !== 'loading' && Boolean(activeProjectId) && Boolean(spec);
  const latestChecks: any = proof ? (proof as any) : specChecks;
    const summary = useMemo(() => (spec ? summaryFromMarkdown([(spec as any).requirements_md, (spec as any).design_md].filter(Boolean).join('\n')) : ''), [spec]);

  const checkItems = ((latestChecks as any)?.checks ?? []) as any[];
  const passedChecks = checkItems.filter((c: any) => c.passed === true || c.status === 'pass' || (c.earned ?? 0) > 0).length;
  const totalChecks = checkItems.length;
  const hasBuild = Boolean(activeRun);

  const nextStep = !spec ? 1 : !hasBuild ? 2 : 3;

  async function onGenerate() {
    await generateSpec(brief, template);
  }

  async function onStartBuild() {
    await startRun(brief, template);
    setShowLogs(true);
  }

  return (
    <div className="view">
      <ViewHead
        code="Step by step"
        title="Turn your idea into a build report"
        description="Write what you want to build. RepoRx makes a simple plan, runs a safe demo build, and shows a clear pass/fail report. No AI key needed for demo."
        aside={
          activeProject ? (
            <Badge tone="accent">Project: {activeProject.name}</Badge>
          ) : (
            <Badge tone="warn">No project selected</Badge>
          )
        }
      />

      <div className="step-strip">
        <div className={`step-pill ${nextStep === 1 ? 'active' : spec ? 'done' : ''}`}>
          <span className="step-num">1</span>
          <span>Describe idea</span>
        </div>
        <div className="step-line" />
        <div className={`step-pill ${nextStep === 2 ? 'active' : hasBuild ? 'done' : ''}`}>
          <span className="step-num">2</span>
          <span>Generate plan</span>
        </div>
        <div className="step-line" />
        <div className={`step-pill ${nextStep === 3 ? 'active' : proof ? 'done' : ''}`}>
          <span className="step-num">3</span>
          <span>Build &amp; report</span>
        </div>
      </div>

      <div className="grid-two">
        <Panel
          title="1. Describe what you want"
          actions={<Badge tone={spec ? 'good' : 'muted'}>{spec ? 'Plan ready' : 'Start here'}</Badge>}
        >
          <div className="brief-stack">
            {!activeProject && (
              <div className="banner">
                <p><strong>Pick or create a project first.</strong> Your plan and build report will be saved there.</p>
                <div className="actions" style={{ marginTop: 10 }}>
                  <Button size="sm" variant="subtle" onClick={() => onNavigate('projects')}>Go to Projects</Button>
                </div>
              </div>
            )}

            <Field
              label="Your app idea"
              htmlFor="brief"
              hint="Use simple words. Example: who uses it, what they can do, and what result you want."
            >
              <textarea
                id="brief"
                className="input brief-input"
                rows={6}
                spellCheck={false}
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                placeholder="Example: A delivery app where customers place orders, stores accept them, and admins track payments."
              />
            </Field>

            <div className="brief-grid">
              <Field label="App type">
                <div className="chips">
                  {TEMPLATES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className={`chip${template === item.value ? ' active' : ''}`}
                      onClick={() => setTemplate(item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Project">
                <div className="project-picked">
                  <strong>{activeProject?.name ?? 'No project selected'}</strong>
                  <button type="button" className="link-btn" onClick={() => onNavigate('projects')}>
                    {activeProject ? 'Change' : 'Choose project'}
                  </button>
                </div>
              </Field>
            </div>

            <div className="actions">
              <Button
                variant="primary"
                onClick={() => void onGenerate()}
                disabled={!briefOk}
                loading={busy === 'spec'}
              >
                {spec ? 'Regenerate plan' : 'Generate plan'}
              </Button>
              <span className="meta-line">
                {mode === 'db' ? 'Saved to your workspace.' : 'Demo mode: works without setup.'}
              </span>
            </div>

            <div className="hint-box">
              <p className="hint-title">Good to include</p>
              <ul className="clean-list">
                <li>Who will use the app (customer, admin, staff).</li>
                <li>Main thing they should be able to do.</li>
                <li>Any result you need (report, invoice, booking, dashboard).</li>
              </ul>
            </div>
          </div>
        </Panel>

        <Panel
          title="2. Your plan"
          actions={
            spec ? <Badge tone="accent">{(spec as any).id ?? spec.project_id.slice(0, 8)}</Badge> : <Badge tone="muted">not generated</Badge>
          }
        >
          {!spec ? (
            <Empty title="No plan yet" >
              Write your idea on the left and click <strong>Generate plan</strong>.
            </Empty>
          ) : (
            <div className="side-stack">
              <div className="banner">
                <p><strong>Plan is ready.</strong> This is a simple build plan made from your idea.</p>
                <p className="dim">{summary || 'Open details to see the full plan.'}</p>
              </div>

              <div className="spec-facts">
                <div><span>Project</span><strong>{activeProject?.name ?? 'Project'}</strong></div>
                <div><span>App type</span><strong>{activeProject?.template ?? template}</strong></div>
                <div><span>Readiness</span><strong>{(spec as any).readiness ?? 0}%</strong></div>
                <div><span>Version</span><strong className="mono">v{(spec as any).version ?? 1}</strong></div>
              </div>

              {latestChecks && (
                <div className="metric">
                  <div className="metric-top">
                    <span>{proof ? 'Build proof score' : 'Plan quality check'}</span>
                    <strong>{latestChecks.score} / {latestChecks.max_score}</strong>
                  </div>
                  {proof && (proof as any).simulated && <p className="meta-line">Demo/simulated evidence is labeled. Real scanner proof requires a real scan.</p>}
                  <Meter
                    value={Number((latestChecks as any).score ?? (latestChecks as any).readiness ?? (spec as any).readiness ?? 0)}
                    max={100}
                    tone={(Number((latestChecks as any).score ?? (latestChecks as any).readiness ?? (spec as any).readiness ?? 0) >= 50) ? 'good' : 'warn'}
                  />
                  <p>{((latestChecks as any).pass ?? (Number((latestChecks as any).readiness ?? (spec as any).readiness ?? 0) >= 50)) ? 'The plan covers the basics.' : 'The plan was generated, but some checks need review.'}</p>
                </div>
              )}

              <div className="actions">
                <Button variant="primary" onClick={() => void onStartBuild()} disabled={!canRun} loading={busy === 'run'}>
                  Run build
                </Button>
                <Button
                  variant="subtle"
                  onClick={() => setSpecTab((v) => (v === 'details' ? 'summary' : 'details'))}
                >
                  {specTab === 'details' ? 'Hide details' : 'Show full plan'}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {spec && specTab === 'details' && (
        <Panel title="Full plan details" actions={<Badge tone="neutral">for review</Badge>}>
          <div className="doc">
            <pre>{[(spec as any).requirements_md, (spec as any).design_md, (spec as any).tasks_md].filter(Boolean).join('\n\n---\n\n')}</pre>
          </div>
        </Panel>
      )}

      <Panel
        title="3. Build and report"
        actions={
          activeRun ? <Badge tone={toneForStatus(activeRun.status)}>{humanRunStatus(activeRun.status)}</Badge> : <Badge tone="muted">not started</Badge>
        }
      >
        {!spec ? (
          <Empty title="Build comes after the plan">
            Generate a plan first. Then you can run the build and see the report here.
          </Empty>
        ) : (
          <div className="side-stack">
            <div className="run-strip">
              <div className="run-strip-main">
                <StatusDot tone={activeRun ? toneForStatus(activeRun.status) : 'muted'} pulse={activeRun?.status === 'running'} />
                <div>
                  <div className="run-strip-title">{humanRunStatus(activeRun?.status)}</div>
                  <div className="run-strip-id">
                    {activeRun ? `Build ID: ${activeRun.id.slice(0, 12)}...` : 'Ready when you are.'}
                  </div>
                </div>
              </div>
              <div className="run-strip-actions actions">
                {!activeRun && (
                  <Button variant="primary" onClick={() => void onStartBuild()} disabled={!canRun} loading={busy === 'run'}>
                    Run build
                  </Button>
                )}
                {activeRun?.status === 'running' && (
                  <Button variant="subtle" onClick={() => void runAction('cancel')} loading={busy === 'action:cancel'}>
                    Cancel
                  </Button>
                )}
                {activeRun && (activeRun.status === 'failed' || activeRun.status === 'blocked' || activeRun.status === 'cancelled') && (
                  <Button variant="primary" onClick={() => void runAction('retry')} loading={busy === 'action:retry'}>
                    Run again
                  </Button>
                )}
                {activeRun && (
                  <Button variant="subtle" onClick={() => void refreshRun()} loading={!!busy && busy === `run:${activeRun.id}`}>
                    Refresh
                  </Button>
                )}
              </div>
            </div>

            <div className="run-stats">
              <div className="stat">
                <span className="stat-label">Status</span>
                <span className="stat-value small">{humanRunStatus(activeRun?.status)}</span>
                <span className="stat-note">{activeRun ? `Started ${formatTime(activeRun.started_at)}` : 'Waiting to start'}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Report score</span>
                <span className="stat-value">{proof ? `${proof.score}` : '?'}<span className="stat-of">/100</span></span>
                <span className="stat-note">{proof ? ((proof.score ?? 0) >= 70 ? 'Looks good' : 'Needs review') : 'Appears after build'}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Checks passed</span>
                <span className="stat-value">{totalChecks ? `${passedChecks}/${totalChecks}` : '?'}</span>
                <span className="stat-note">{totalChecks ? 'Basic build checks' : 'No checks yet'}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Time</span>
                <span className="stat-value small">{activeRun ? formatMs(activeRun.ms) : '?'}</span>
                <span className="stat-note">{activeRun ? `Cost ${formatCost(activeRun.cost_usd)}` : 'Demo build'}</span>
              </div>
            </div>

            <div className="report-grid">
              <div className="report-card">
                <div className="side-head">
                  <h3>What happened</h3>
                  <Badge tone={activeRun ? toneForStatus(activeRun.status) : 'muted'}>{activeRun?.status ?? 'idle'}</Badge>
                </div>
                {!nodes.length ? (
                  <p className="dim">The build steps will appear here after you run the build.</p>
                ) : (
                  <div className="steps">
                    {nodes.map((node) => (
                      <div className="step-row" key={node.id}>
                        <StatusDot tone={toneForStatus(node.status)} pulse={node.status === 'running'} />
                        <div className="step-row-main">
                          <div className="step-row-top">
                            <strong>{node.label || node.key}</strong>
                            <span className={`step-status ${node.status}`}>{node.status}</span>
                          </div>
                          <p>{node.detail || (node.status === 'queued' ? 'Waiting...' : node.status === 'running' ? 'Working...' : 'Done.')}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="report-card">
                <div className="side-head">
                  <h3>Build report</h3>
                  {proof ? <Badge tone={(proof.score ?? 0) >= 70 ? 'good' : 'warn'}>{proof.score}/100</Badge> : <Badge tone="muted">pending</Badge>}
                </div>
                {!proof ? (
                  <p className="dim">The report appears when the build finishes. It shows what passed and what needs attention.</p>
                ) : (
                  <div className="side-stack">
                    <div className="metric" style={{ paddingTop: 0 }}>
                      <div className="metric-top">
                        <span>Overall score</span>
                        <strong>{proof.score} / {100}</strong>
                      </div>
                      <Meter value={proof.score} max={100} tone={(proof.score ?? 0) >= 70 ? 'good' : 'warn'} />
                    </div>
                    <div className="check-list compact">
                      {(proof.checks ?? []).slice(0, 6).map((check: any) => (
                        <div className="check" key={check.id ?? check.name ?? check.label}>
                          <div className="check-main">
                            <StatusDot tone={(check.passed === true || check.status === 'pass' || (Number(check.earned ?? 0) >= Number(check.weight ?? 1))) ? 'good' : 'bad'} />
                            <div>
                              <div className="check-name">{checklistLabel(check.name ?? check.label ?? 'Check')}</div>
                              {(check.detail || check.evidence?.detail) && <div className="check-detail">{String(check.detail ?? check.evidence?.detail ?? '')}</div>}
                            </div>
                          </div>
                          <div className="check-points">{check.score ?? check.earned ?? 0}/{check.max_score ?? check.weight ?? 0}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {activeRun && (
              <div className="details-block">
                <div className="details-head">
                  <div>
                    <h3>Technical details</h3>
                    <p>Optional. Useful for debugging, not needed for normal use.</p>
                  </div>
                  <Button size="sm" variant="subtle" onClick={() => setShowLogs((v) => !v)}>
                    {showLogs ? 'Hide logs' : 'Show logs'}
                  </Button>
                </div>
                {showLogs && (
                  <div className="log" aria-label="Build logs">
                    {logs.length === 0 ? (
                      <div className="log-empty">No logs yet.</div>
                    ) : (
                      logs.slice(-120).map((line) => (
                        <div className="log-line" key={`${line.seq}-${line.ts}`}>
                          <span className="log-seq">{String(line.seq).padStart(3, '0')}</span>
                          <span className="log-time">{formatTime(line.ts)}</span>
                          <span className="log-type">{line.type}</span>
                          <span className="log-msg">{line.message ?? ''}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            <p className="meta-line">
              This demo build checks the generated app structure and health. It is a safe preview, not a production deployment.
            </p>
          </div>
        )}
      </Panel>
    </div>
  );
}
