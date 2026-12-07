'use client';

import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  Panel,
  StatusDot,
  ViewHead,
  formatCost,
  formatDate,
  formatTime,
  toneForStatus,
} from './ui';

export default function AuditView({ embedded = false }: { embedded?: boolean }) {
  const {
    activeRun,
    proof,
    audit,
    auditVerify,
    bundleVerify,
    busy,
    loadAudit,
    verifyAudit,
    tamperAudit,
    downloadBundle,
    verifyBundle,
  } = useWorkspace();

  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadedRun = useRef<string | null>(null);

  useEffect(() => {
    if (!activeRun) return;
    if (loadedRun.current === activeRun.id) return;
    loadedRun.current = activeRun.id;
    void loadAudit();
  }, [activeRun, loadAudit]);

  useEffect(() => {
    if (!activeRun) loadedRun.current = null;
  }, [activeRun]);

  const chainOk = auditVerify?.chain_ok ?? audit?.chain_ok ?? false;
  const headHash = auditVerify?.head_hash ?? audit?.head_hash ?? '';
  const eventCount = auditVerify?.event_count ?? audit?.event_count ?? 0;

  const proofPass = ((proof?.checks ?? []) as any[]).filter((check: any) => Boolean(check.passed) || check.status === 'pass' || ((check.earned ?? 0) >= (check.weight ?? 0))).length;
  const proofTotal = (proof?.checks ?? []).length;

  return (
    <div className={embedded ? 'view embedded' : 'view'}>
      {!embedded && (
        <ViewHead
          code="Advanced"
          title="Activity record"
          description="A detailed record of what happened during the build. Useful for proof and debugging."
          aside={
            <>
              <Button size="sm" variant="subtle" onClick={() => void loadAudit()} loading={busy === 'audit'} disabled={!activeRun}>
                Refresh
              </Button>
              <Button size="sm" variant="primary" onClick={() => void verifyAudit()} loading={busy === 'audit-verify'} disabled={!activeRun}>
                Check record
              </Button>
            </>
          }
        />
      )}

      {embedded && (
        <div className="section-inline-head">
          <div>
            <h2>Activity record</h2>
            <p>A detailed record of build actions. Useful for proof and debugging.</p>
          </div>
          <div className="actions">
            <Button size="sm" variant="subtle" onClick={() => void loadAudit()} loading={busy === 'audit'} disabled={!activeRun}>
              Refresh
            </Button>
            <Button size="sm" variant="subtle" onClick={() => void verifyAudit()} loading={busy === 'audit-verify'} disabled={!activeRun}>
              Check record
            </Button>
          </div>
        </div>
      )}

      {!activeRun ? (
        <Panel title="Activity record">
          <Empty title="No build selected">Run a build first. Its activity record will appear here.</Empty>
        </Panel>
      ) : (
        <>
          <div className="grid-two">
            <Panel
              title="Report summary"
              actions={<Badge tone={proof ? ((proof.score ?? 0) >= 70 ? 'good' : 'warn') : 'muted'}>{proof ? `${proof.score}/${100}` : 'no report'}</Badge>}
            >
              {!proof ? (
                <Empty title="No report yet">The report appears after a build finishes.</Empty>
              ) : (
                <div className="side-stack">
                  <div className="big-number small">
                    <span className="num">{proof.score}</span>
                    <span className="of">/ {100}</span>
                  </div>
                  <p className="meta-line">{proofPass}/{proofTotal} checks passed</p>
                  {proof.simulated && <p className="meta-line"><Badge tone="warn">demo/simulated evidence</Badge> This score is based on recorded evidence; missing real scanner/runtime proof does not count as passed.</p>}
                  <div className="check-list">
                    {((proof?.checks ?? []) as any[]).map((check: any) => (
                        <div className="check" key={String(check.id ?? check.label ?? check.name ?? check.seq ?? Math.random())}>
                          <div className="check-main">
                            <StatusDot tone={(check.passed === true || check.status === 'pass' || ((check.earned ?? 0) >= (check.weight ?? 0))) ? 'good' : 'bad'} />
                            <div>
                              <div className="check-name">{String(check.label ?? check.name ?? 'Check')}</div>
                              {(check.detail || check.message) && <div className="check-detail">{String(check.detail ?? check.message ?? '')}</div>}
                            </div>
                          </div>
                          <div className="check-points">{Number(check.score ?? check.earned ?? 0)}/{Number(check.max_score ?? check.weight ?? 0)}</div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </Panel>

            <Panel
              title="Record status"
              actions={<Badge tone={chainOk ? 'good' : 'warn'}>{chainOk ? 'looks OK' : 'not checked'}</Badge>}
            >
              <p className="panel-note">This is a tamper-check record. Normal users can ignore it.</p>
              <div className="spec-facts">
                <div><span>Build</span><strong className="mono">{activeRun.id.slice(0, 12)}...</strong></div>
                <div><span>Status</span><strong>{activeRun.status}</strong></div>
                <div><span>Events recorded</span><strong>{eventCount}</strong></div>
                <div><span>Cost</span><strong>{formatCost(activeRun.cost_usd)}</strong></div>
              </div>
              <div className="hash-box">
                <span className="field-label">Record fingerprint</span>
                <div className="hash">{headHash || 'No record yet'}</div>
              </div>
              <div className="actions wrap" style={{ marginTop: 14 }}>
                <Button size="sm" variant="subtle" onClick={() => void tamperAudit(false)} loading={busy === 'audit-tamper'} disabled={!activeRun || eventCount === 0}>
                  Test tamper detection
                </Button>
              </div>
              {auditVerify && (
                <div className="banner" style={{ marginTop: 12 }}>
                  <p><Badge tone={auditVerify.chain_ok ? 'good' : 'bad'}>{auditVerify.chain_ok ? 'Record OK' : 'Record problem'}</Badge> checked {auditVerify.event_count} events.</p>
                  <p className="dim">First bad event: {(auditVerify as any).first_bad_seq ?? (auditVerify as any).broken_at ?? 'none'}</p>
                </div>
              )}
            </Panel>
          </div>

          <Panel
            title="Download report bundle"
            actions={
              <div className="actions">
                <Button size="sm" variant="subtle" onClick={() => void downloadBundle()} loading={busy === 'bundle'} disabled={!activeRun}>
                  Download
                </Button>
                <Button size="sm" variant="subtle" onClick={() => fileInput.current?.click()} loading={busy === 'bundle-verify'} disabled={!activeRun}>
                  Check a file
                </Button>
                <input
                  ref={fileInput}
                  className="hidden-file"
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    setUploadError(null);
                    void verifyBundle(file).catch((err) => {
                      setUploadError(err instanceof Error ? err.message : 'Could not check that file.');
                    });
                  }}
                />
              </div>
            }
          >
            <p className="panel-note">Downloads a ZIP with the report and record. You can also check a ZIP file.</p>
            {uploadError && <p className="inline-error">{uploadError}</p>}
            {bundleVerify && (
              <div className="banner" style={{ marginBottom: 12 }}>
                <p>
                  <Badge tone={bundleVerify.valid ? 'good' : 'bad'}>{bundleVerify.valid ? 'File is valid' : 'File has a problem'}</Badge>
                  {bundleVerify.chain_ok === null ? '' : <span> record {bundleVerify.chain_ok ? 'OK' : 'not OK'}</span>}
                </p>
                {(bundleVerify as any).errors?.length > 0 && <p className="tone-bad">{(bundleVerify as any).errors[0]}</p>}
              </div>
            )}
          </Panel>

          <Panel title="Activity timeline" actions={<Badge tone="neutral">{audit?.events.length ?? 0} events</Badge>}>
            {!audit || audit.events.length === 0 ? (
              <Empty title="No activity yet">The build activity will appear here.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Time</th>
                      <th>What happened</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.events.slice(0, 200).map((event: any) => (
                      <tr key={event.id ?? event.seq ?? `${event.seq}-${event.ts}`}>
                        <td className="mono dim">{event.seq}</td>
                        <td className="mono dim">{formatTime(event.created_at ?? event.ts)}</td>
                        <td>
                          <div className="cell-title">
                            <span className="name">{event.action ?? event.type ?? 'event'}</span>
                            <span className="cell-sub">{event.actor_type ?? 'system'}{(event.entity_type || event.node_key) ? ` / ${event.entity_type ?? event.node_key}` : ''}</span>
                          </div>
                        </td>
                        <td><Badge tone={toneForStatus(event.status ?? 'ok')}>{event.status ?? 'ok'}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
