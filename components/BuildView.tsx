'use client';

import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import type { ViewKey } from '../lib/types';
import {
  Badge,
  Button,
  Empty,
  Field,
  KeyValue,
  Meter,
  Panel,
  StatusDot,
  ViewHead,
  formatCost,
  formatMs,
  formatTime,
  toneForStatus,
} from './ui';

const TEMPLATES = ['clinic', 'web-app', 'saas', 'ecommerce', 'internal', 'hackathon'];

function summaryFromMarkdown(markdown: string): string {
  const lines = markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('|'));
  return lines.slice(0, 3).join(' ').slice(0, 360);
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
    'Clinic booking app with doctors, slots, patients and invoices. Patients book, staff confirm, invoices stay tenant-scoped.',
  );
  const [template, setTemplate] = useState('clinic');
  const [docTab, setDocTab] = useState<'requirements' | 'design' | 'tasks'>('requirements');

  const runId = activeRun?.id;
  const runStatus = activeRun?.status;

  useEffect(() => {
    if (!runId || !runStatus || (runStatus !== 'queued' && runStatus !== 'running')) return;
    const timer = window.setInterval(() => {
      void refreshRun();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [refreshRun, runId, runStatus]);

  const readiness = spec?.readiness ?? analyze?.spec.readiness ?? 0;
  const summary = spec
    ? summaryFromMarkdown(spec.requirements_md)
    : analyze?.spec.summary ?? 'Generate a spec to see the build brief.';

  const document = useMemo(() => {
    if (!spec) return '';
    if (docTab === 'design') return spec.design_md;
    if (docTab === 'tasks') return spec.tasks_md;
    return spec.requirements_md;
  }, [docTab, spec]);

  const terminal = activeRun ? ['passed', 'failed', 'blocked', 'cancelled'].includes(activeRun.status) : false;
  const canRun = mode === 'db' && Boolean(activeProjectId) && brief.trim().length > 0;

  return (
    <div className="view">
      <ViewHead
        code="01 / BUILD"
        title="Build console"
        description="One brief moves through spec, schema, API, sandbox, proof and audit. Every node records its own evidence."
        aside={
          <div className="head-badges">
            <Badge tone={mode === 'db' ? 'good' : 'warn'}>
              {mode === 'db' ? 'postgres workspace' : 'zero-key preview'}
            </Badge>
            {activeRun && <Badge tone={toneForStatus(activeRun.status)}>{activeRun.status}</Badge>}
            {spec?.simulated && <Badge tone="warn">spec simulated</Badge>}
          </div>
        }
      />

      {mode === 'preview' && (
        <div className="banner">
          <strong>Preview mode.</strong> No database is configured, so projects and the run engine are
          locked. The spec analyzer is real and deterministic; set <code>DATABASE_URL</code> to unlock
          the full build loop.
        </div>
      )}

      <Panel
        index="01"
        title="Brief"
        actions={
          <span className="panel-note mono">
            {brief.trim().length} chars · {template}
          </span>
        }
      >
        <div className="brief-grid">
          <textarea
            className="input textarea brief-input"
            value={brief}
            spellCheck={false}
            rows={6}
            aria-label="Build brief"
            onChange={(event) => setBrief(event.target.value)}
          />
          <div className="brief-side">
            <Field label="Template" htmlFor="template">
              <select
                id="template"
                className="input select"
                value={template}
                onChange={(event) => setTemplate(event.target.value)}
              >
                {TEMPLATES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
            <div className="actions">
              <Button
                variant="primary"
                loading={busy === 'spec'}
                onClick={() => void generateSpec(brief, template)}
              >
                {mode === 'db' ? 'Generate spec' : 'Preview spec'}
              </Button>
              <Button
                loading={busy === 'run'}
                disabled={!canRun}
                onClick={() => void startRun(brief, template)}
                title={mode === 'db' ? 'Start the run engine' : 'Requires Postgres'}
              >
                Run build
              </Button>
            </div>
            <p className="field-hint">
              {mode === 'db'
                ? 'Generation is deterministic unless Ollama or a provider key is live. The response says which.'
                : 'The analyzer needs no key. The run engine needs Postgres, not a paid model.'}
            </p>
          </div>
        </div>
      </Panel>

      <div className="build-split">
        <Panel
          index="02"
          title="Spec"
          actions={
            spec ? (
              <span className="panel-note mono">
                v{spec.version} · {spec.open_questions.length} open questions
              </span>
            ) : (
              <span className="panel-note mono">readiness</span>
            )
          }
        >
          {!spec && !analyze ? (
            <Empty title="No spec yet">
              Enter a brief above. The analyzer turns it into screens, entities, endpoints and risks.
            </Empty>
          ) : (
            <>
              <div className="readiness">
                <div>
                  <p className="kicker">Readiness</p>
                  <p className="big-number">
                    {readiness}
                    <small>/100</small>
                  </p>
                </div>
                <Meter value={readiness} tone={readiness >= 70 ? 'good' : readiness >= 40 ? 'warn' : 'bad'} />
              </div>

              <p className="summary">{summary}</p>

              {activeProject && (
                <p className="meta-line">
                  project <strong>{activeProject.name}</strong> · id <code>{activeProject.id.slice(0, 8)}</code>
                </p>
              )}

              <div className="spec-section">
                <p className="kicker">Screens</p>
                <div className="chips">
                  {(spec?.screens ?? analyze?.spec.screens ?? []).map((screen) => (
                    <span className="chip" key={screen}>
                      {screen}
                    </span>
                  ))}
                </div>
              </div>

              <div className="spec-section">
                <p className="kicker">Entities</p>
                {spec ? (
                  <ul className="entity-list">
                    {spec.entities.map((entity) => (
                      <li key={entity.name}>
                        <strong>{entity.name}</strong>
                        <span>{entity.fields.join(' · ') || 'fields pending'}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="chips">
                    {(analyze?.spec.entities ?? []).map((entity) => (
                      <span className="chip" key={entity}>
                        {entity}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="spec-section">
                <p className="kicker">API map</p>
                {spec ? (
                  <div className="table-wrap">
                    <table className="table compact">
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th>Path</th>
                          <th>Purpose</th>
                        </tr>
                      </thead>
                      <tbody>
                        {spec.api_map.map((route) => (
                          <tr key={`${route.method}-${route.path}`}>
                            <td>
                              <Badge tone="neutral">{route.method}</Badge>
                            </td>
                            <td className="mono">{route.path}</td>
                            <td className="dim">{route.purpose}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <ul className="plain-list">
                    {(analyze?.spec.apis ?? []).map((item) => (
                      <li className="mono" key={item}>
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="spec-section">
                <p className="kicker">Risks</p>
                {spec ? (
                  <ul className="risk-list">
                    {spec.risks.map((risk) => (
                      <li key={risk.risk}>
                        <span>{risk.risk}</span>
                        <small>{risk.mitigation}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="risk-list">
                    {(analyze?.spec.risks ?? []).map((risk) => (
                      <li key={risk}>
                        <span>{risk}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {spec && (
                <div className="spec-docs">
                  <div className="tabs" role="tablist" aria-label="Spec documents">
                    {(['requirements', 'design', 'tasks'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={docTab === tab}
                        className={`tab${docTab === tab ? ' active' : ''}`}
                        onClick={() => setDocTab(tab)}
                      >
                        {tab}.md
                      </button>
                    ))}
                  </div>
                  <pre className="doc">{document}</pre>
                </div>
              )}

              {specChecks && (
                <div className="spec-section">
                  <p className="kicker">Checks</p>
                  <ul className="check-list">
                    {specChecks.checks.map((check) => (
                      <li key={check.id}>
                        <Badge tone={toneForStatus(check.status)}>{check.status}</Badge>
                        <span>{check.label}</span>
                        <small>{check.detail}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel
          index="03"
          title="Execution"
          actions={
            activeRun ? (
              <div className="actions tight">
                {activeRun.status === 'running' && (
                  <Button size="sm" onClick={() => void runAction('pause')} loading={busy === 'action:pause'}>
                    Pause
                  </Button>
                )}
                {activeRun.status === 'blocked' && (
                  <Button size="sm" onClick={() => void runAction('resume')} loading={busy === 'action:resume'}>
                    Resume
                  </Button>
                )}
                {activeRun.status === 'failed' && (
                  <Button size="sm" onClick={() => void runAction('retry')} loading={busy === 'action:retry'}>
                    Retry
                  </Button>
                )}
                {!terminal && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void runAction('cancel')}
                    loading={busy === 'action:cancel'}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            ) : (
              <span className="panel-note mono">no run</span>
            )
          }
        >
          {!activeRun ? (
            <Empty title="Execution is idle">
              {mode === 'db'
                ? 'Press Run build after generating a spec. The worker advances the DAG and streams events.'
                : 'Connect Postgres to unlock the run engine. Preview mode only generates the spec.'}
            </Empty>
          ) : (
            <>
              <KeyValue
                columns={2}
                items={[
                  {
                    key: 'status',
                    value: <Badge tone={toneForStatus(activeRun.status)}>{activeRun.status}</Badge>,
                  },
                  { key: 'mode', value: <span className="mono">{activeRun.mode}</span> },
                  { key: 'nodes', value: `${activeRun.passed_count}/${activeRun.node_count} passed` },
                  { key: 'readiness', value: `${activeRun.readiness}/100` },
                  {
                    key: 'proof',
                    value:
                      activeRun.proof_score === null ? 'pending' : `${activeRun.proof_score}/100`,
                  },
                  { key: 'elapsed', value: formatMs(activeRun.ms) },
                  { key: 'tokens', value: activeRun.tokens.toLocaleString() },
                  { key: 'cost', value: formatCost(activeRun.cost_usd) },
                  { key: 'started', value: formatTime(activeRun.started_at) },
                  { key: 'run id', value: <code>{activeRun.id.slice(0, 8)}</code> },
                ]}
              />

              <div className="node-list">
                {nodes.map((node, index) => (
                  <div className={`node-row status-${node.status}`} key={node.id}>
                    <span className="node-seq">{String(index + 1).padStart(2, '0')}</span>
                    <StatusDot tone={toneForStatus(node.status)} pulse={node.status === 'running'} />
                    <div className="node-main">
                      <div className="node-top">
                        <strong>{node.label}</strong>
                        <span className="mono dim">{node.kind}</span>
                        {node.approval_required && <Badge tone="warn">approval</Badge>}
                        {node.findings_count > 0 && (
                          <Badge tone="bad">{node.findings_count} findings</Badge>
                        )}
                      </div>
                      <p>{node.detail ?? node.output ?? '—'}</p>
                    </div>
                    <span className="node-ms mono">{formatMs(node.ms)}</span>
                  </div>
                ))}
                {nodes.length === 0 && <p className="dim">Waiting for the worker to materialize nodes.</p>}
              </div>
            </>
          )}
        </Panel>
      </div>

      <Panel
        index="04"
        title="Proof"
        actions={
          <div className="actions tight">
            <Button size="sm" onClick={() => void refreshRun()} disabled={!activeRun}>
              Recompute
            </Button>
            <Button size="sm" variant="subtle" onClick={() => onNavigate('audit')} disabled={!activeRun}>
              Open audit
            </Button>
          </div>
        }
      >
        {!proof ? (
          <Empty title="No proof report yet">
            Proof is computed from run evidence, not from a claim. Finish a run, then reopen this panel.
          </Empty>
        ) : (
          <div className="proof-grid">
            <div className="proof-score">
              <p className="kicker">Score</p>
              <p className="big-number">
                {proof.score}
                <small>/100</small>
              </p>
              {proof.signature ? (
                <p className="mono dim">sig {proof.signature.slice(0, 18)}…</p>
              ) : (
                <p className="mono dim">unsigned (demo key)</p>
              )}
              {proof.simulated && <Badge tone="warn">simulated evidence</Badge>}
            </div>
            <ul className="proof-checks">
              {proof.checks.map((check) => (
                <li key={check.id}>
                  <Badge tone={toneForStatus(check.status)}>{check.status}</Badge>
                  <div>
                    <strong>{check.label}</strong>
                    <small>{check.evidence && Object.keys(check.evidence).length ? JSON.stringify(check.evidence) : 'no evidence'}</small>
                  </div>
                  <span className="mono">
                    {check.earned}/{check.weight}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <Panel
        index="05"
        title="Event log"
        flush
        actions={<span className="panel-note mono">{logs.length} lines</span>}
      >
        <div className="log">
          {logs.length === 0 ? (
            <p className="log-empty">No events. Start a build to stream the worker log.</p>
          ) : (
            logs.map((line) => (
              <div className="log-line" key={`${line.seq}-${line.ts}`}>
                <span className="log-seq">{String(line.seq).padStart(4, '0')}</span>
                <span className="log-time">{formatTime(line.ts)}</span>
                <span className={`log-type type-${line.type}`}>{line.type}</span>
                <span className="log-msg">{line.message || JSON.stringify(line.payload)}</span>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
