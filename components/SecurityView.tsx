'use client';

import { useMemo } from 'react';
import { useWorkspace } from '../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  KeyValue,
  Panel,
  StatusDot,
  ViewHead,
  formatDate,
  formatMs,
  severityTone,
  toneForStatus,
} from './ui';

function edgeModules(edge: Record<string, unknown>) {
  return Object.entries(edge)
    .filter(([, value]) => value && typeof value === 'object' && 'enabled' in (value as object))
    .map(([key, value]) => {
      const record = value as { enabled?: boolean; note?: string; behavior?: string };
      return {
        key,
        enabled: Boolean(record.enabled),
        note: record.note ?? '',
        behavior: record.behavior,
      };
    });
}

export default function SecurityView() {
  const {
    mode,
    meta,
    policy,
    isolation,
    rls,
    findings,
    scan,
    activeRun,
    busy,
    loadPolicy,
    runIsolation,
    runRls,
    runScan,
    loadFindings,
  } = useWorkspace();

  const counts = useMemo(() => {
    const base: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const finding of findings) {
      base[finding.severity] = (base[finding.severity] ?? 0) + 1;
    }
    return base;
  }, [findings]);

  const modules = meta ? edgeModules(meta.edge) : [];

  return (
    <div className="view">
      <ViewHead
        code="04 / SECURITY"
        title="Security gate"
        description="Taint scanning, secret detection, RLS isolation and an approval policy. A configured flag is never presented as a verified control."
        aside={
          <div className="head-badges">
            <Badge tone={mode === 'db' ? 'good' : 'warn'}>
              {mode === 'db' ? 'database-backed' : 'defaults only'}
            </Badge>
            {policy?.simulated && <Badge tone="warn">policy simulated</Badge>}
            {activeRun ? (
              <Badge tone={toneForStatus(activeRun.status)}>run {activeRun.id.slice(0, 8)}</Badge>
            ) : (
              <Badge tone="muted">no run selected</Badge>
            )}
          </div>
        }
      />

      <div className="split">
        <Panel
          index="01"
          title="Policy"
          actions={
            <Button size="sm" variant="subtle" onClick={() => void loadPolicy()} loading={busy === 'refresh'}>
              Reload
            </Button>
          }
        >
          {!policy ? (
            <Empty title="Policy not loaded">The zero-key defaults load from the API without a database.</Empty>
          ) : (
            <>
              <div className="spec-section">
                <p className="kicker">Egress allowlist</p>
                <div className="chips">
                  {policy.egress_allowlist.map((host) => (
                    <span className="chip mono" key={host}>
                      {host}
                    </span>
                  ))}
                </div>
              </div>
              <div className="spec-section">
                <p className="kicker">Scan policy</p>
                <pre className="doc small">{JSON.stringify(policy.scan_policy, null, 2)}</pre>
              </div>
              <div className="spec-section">
                <p className="kicker">Approval rules</p>
                <pre className="doc small">{JSON.stringify(policy.approval_rules, null, 2)}</pre>
              </div>
              <p className="meta-line">
                updated {formatDate(policy.updated_at)} ·{' '}
                {policy.simulated ? 'simulated defaults' : 'tenant policy'}
              </p>
            </>
          )}
        </Panel>

        <div className="stack">
          <Panel index="02" title="Isolation">
            <div className="actions">
              <Button
                variant="primary"
                loading={busy === 'isolation'}
                disabled={mode !== 'db'}
                onClick={() => void runIsolation()}
              >
                Tenancy check
              </Button>
              <Button
                loading={busy === 'rls'}
                disabled={mode !== 'db'}
                onClick={() => void runRls()}
              >
                RLS test
              </Button>
            </div>
            {mode !== 'db' && (
              <p className="field-hint">
                Both checks need a live Postgres session. They are disabled rather than faked in preview mode.
              </p>
            )}

            {isolation && (
              <div className={`result-block ${isolation.passed ? 'ok' : 'bad'}`}>
                <div className="result-head">
                  <StatusDot tone={isolation.passed ? 'good' : 'bad'} />
                  <strong>{isolation.passed ? 'Tenant isolation holds' : 'Isolation violation'}</strong>
                  {isolation.simulated && <Badge tone="warn">simulated</Badge>}
                </div>
                <KeyValue
                  columns={3}
                  items={[
                    { key: 'rows visible', value: isolation.rows_visible },
                    { key: 'tenants', value: isolation.tenants_checked },
                    { key: 'tables', value: isolation.tables_checked },
                  ]}
                />
              </div>
            )}

            {rls && (
              <div className={`result-block ${rls.passed ? 'ok' : 'bad'}`}>
                <div className="result-head">
                  <StatusDot tone={rls.passed ? 'good' : 'bad'} />
                  <strong>{rls.passed ? 'RLS policies active' : 'RLS policy gaps'}</strong>
                  {rls.simulated && <Badge tone="warn">simulated</Badge>}
                </div>
                <p className="dim">{rls.tables_checked} tables inspected.</p>
                {rls.violations.length > 0 && (
                  <ul className="plain-list">
                    {rls.violations.map((violation) => (
                      <li key={violation}>{violation}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {!isolation && !rls && (
              <p className="dim">Run a check to capture evidence. Results are scoped to this tenant.</p>
            )}
          </Panel>

          <Panel index="03" title="Edge posture" actions={<span className="panel-note mono">configured ≠ verified</span>}>
            {modules.length === 0 ? (
              <Empty title="No edge modules configured">
                Cloudflare WAF, Access and R2 are not required for the app to run.
              </Empty>
            ) : (
              <ul className="module-list">
                {modules.map((module) => (
                  <li key={module.key}>
                    <StatusDot tone={module.enabled ? 'good' : 'muted'} />
                    <div>
                      <strong>{module.key.replace(/_/g, ' ')}</strong>
                      <small>{module.note || module.behavior || 'configured in server env'}</small>
                    </div>
                    <Badge tone={module.enabled ? 'good' : 'muted'}>
                      {module.enabled ? 'on' : 'off'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="field-hint">
              These flags come from process environment. Dashboard rules must be captured as evidence before
              the report claims them.
            </p>
          </Panel>
        </div>
      </div>

      <Panel
        index="04"
        title="Findings"
        actions={
          <div className="row-actions">
            <Button
              size="sm"
              variant="subtle"
              disabled={!activeRun}
              onClick={() => void loadFindings()}
            >
              Reload
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!activeRun}
              loading={busy === 'scan'}
              onClick={() => void runScan()}
            >
              Scan run
            </Button>
          </div>
        }
      >
        {!activeRun ? (
          <Empty title="Select a run to scan">
            Open a run from Projects or finish a build, then scan its evidence.
          </Empty>
        ) : (
          <>
            <div className="finding-summary">
              <div>
                <p className="kicker">Findings</p>
                <p className="big-inline">{findings.length}</p>
              </div>
              {(['critical', 'high', 'medium', 'low', 'info'] as const).map((severity) => (
                <div className="finding-count" key={severity}>
                  <Badge tone={severityTone(severity)}>{severity}</Badge>
                  <span className="mono">{counts[severity] ?? 0}</span>
                </div>
              ))}
              {scan && (
                <div className="scan-meta mono dim">
                  last scan {formatMs(scan.duration_ms)} · {scan.findings} found ·{' '}
                  {scan.blocked ? 'blocked' : 'clear'}
                  {scan.simulated ? ' · simulated' : ''}
                </div>
              )}
            </div>

            {findings.length === 0 ? (
              <Empty title="No findings on this run">
                A clean scan is still evidence. Re-run it after new imports or node changes.
              </Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>Scanner</th>
                      <th>Rule</th>
                      <th>Location</th>
                      <th>Message</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {findings.map((finding) => (
                      <tr key={finding.id}>
                        <td>
                          <Badge tone={severityTone(finding.severity)}>{finding.severity}</Badge>
                        </td>
                        <td className="mono dim">{finding.scanner}</td>
                        <td className="mono">{finding.rule}</td>
                        <td className="mono dim">
                          {finding.file ?? 'run'}
                          {finding.line ? `:${finding.line}` : ''}
                        </td>
                        <td>{finding.message}</td>
                        <td>
                          <Badge tone={toneForStatus(finding.status)}>{finding.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
