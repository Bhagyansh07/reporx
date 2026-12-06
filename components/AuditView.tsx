'use client';

import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  KeyValue,
  Panel,
  StatusDot,
  ViewHead,
  formatCost,
  formatDate,
  formatTime,
  toneForStatus,
} from './ui';

export default function AuditView() {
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

  return (
    <div className="view">
      <ViewHead
        code="05 / AUDIT"
        title="Evidence and replay"
        description="Every node writes into a hash-chained audit log. Proof is computed from that evidence, and the bundle can be verified offline."
        aside={
          <div className="head-badges">
            {activeRun ? (
              <Badge tone={toneForStatus(activeRun.status)}>run {activeRun.id.slice(0, 8)}</Badge>
            ) : (
              <Badge tone="muted">no run selected</Badge>
            )}
            {activeRun && (
              <Badge tone={chainOk ? 'good' : 'bad'}>{chainOk ? 'chain valid' : 'chain unverified'}</Badge>
            )}
            {proof && <Badge tone={proof.score >= 70 ? 'good' : 'warn'}>proof {proof.score}</Badge>}
          </div>
        }
      />

      {!activeRun ? (
        <Panel index="01" title="No run">
          <Empty title="Select a run to inspect">
            Open a run from Projects. The audit chain, proof checks and bundle all hang off that run.
          </Empty>
        </Panel>
      ) : (
        <>
          <div className="split">
            <Panel
              index="01"
              title="Audit chain"
              actions={
                <div className="row-actions">
                  <Button size="sm" variant="subtle" onClick={() => void loadAudit()} loading={busy === 'audit'}>
                    Reload
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => void verifyAudit()} loading={busy === 'audit-verify'}>
                    Verify
                  </Button>
                </div>
              }
            >
              <div className={`chain-banner ${chainOk ? 'ok' : 'bad'}`}>
                <StatusDot tone={chainOk ? 'good' : 'bad'} />
                <strong>{chainOk ? 'Hash chain intact' : 'Chain is broken'}</strong>
                <span className="mono dim">{eventCount} events</span>
              </div>

              <KeyValue
                columns={2}
                items={[
                  { key: 'head hash', value: <code className="ellipsis">{headHash || '—'}</code> },
                  {
                    key: 'broken at',
                    value: auditVerify?.broken_at === null || auditVerify?.broken_at === undefined
                      ? '—'
                      : `seq ${auditVerify.broken_at}`,
                  },
                  { key: 'run', value: <code>{activeRun.id.slice(0, 12)}</code> },
                  {
                    key: 'status',
                    value: <Badge tone={toneForStatus(activeRun.status)}>{activeRun.status}</Badge>,
                  },
                ]}
              />

              <div className="tamper-row">
                <Button
                  variant="danger"
                  size="sm"
                  loading={busy === 'audit-tamper'}
                  onClick={() => void tamperAudit(false)}
                >
                  Tamper one row
                </Button>
                <Button
                  size="sm"
                  loading={busy === 'audit-restore'}
                  onClick={() => void tamperAudit(true)}
                >
                  Restore row
                </Button>
                <p className="field-hint">
                  Tamper edits a stored payload without updating its hash. Verify must reject it; restore
                  puts the original value back.
                </p>
              </div>

              {auditVerify && (
                <div className={`result-block ${auditVerify.chain_ok ? 'ok' : 'bad'}`}>
                  <div className="result-head">
                    <StatusDot tone={auditVerify.chain_ok ? 'good' : 'bad'} />
                    <strong>
                      {auditVerify.chain_ok
                        ? `Verified ${auditVerify.event_count} events`
                        : `Broken at seq ${auditVerify.broken_at ?? '?'}`}
                    </strong>
                  </div>
                </div>
              )}
            </Panel>

            <Panel
              index="02"
              title="Proof"
              actions={
                proof ? <span className="panel-note mono">{proof.simulated ? 'simulated' : 'signed'}</span> : null
              }
            >
              {!proof ? (
                <Empty title="No proof report">
                  Proof is computed once the run reaches a terminal state. Recompute from the build console.
                </Empty>
              ) : (
                <>
                  <div className="proof-score compact">
                    <p className="kicker">Score</p>
                    <p className="big-number">
                      {proof.score}
                      <small>/100</small>
                    </p>
                    <p className="mono tiny dim">
                      {proof.signature ? `sig ${proof.signature.slice(0, 24)}...` : 'unsigned demo report'}
                    </p>
                    <p className="mono tiny dim">key {proof.key_id ?? 'ephemeral'}</p>
                    <p className="mono tiny dim">generated {formatTime(proof.generated_at)}</p>
                  </div>
                  <ul className="proof-checks">
                    {proof.checks.map((check) => (
                      <li key={check.id}>
                        <Badge tone={toneForStatus(check.status)}>{check.status}</Badge>
                        <div>
                          <strong>{check.label}</strong>
                          <small>
                            {Object.keys(check.evidence ?? {}).length
                              ? JSON.stringify(check.evidence)
                              : 'no evidence'}
                          </small>
                        </div>
                        <span className="mono">
                          {check.earned}/{check.weight}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>
          </div>

          <Panel
            index="03"
            title="Bundle"
            actions={
              <div className="row-actions">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy === 'bundle'}
                  disabled={activeRun.status === 'running' || activeRun.status === 'queued'}
                  onClick={() => void downloadBundle()}
                >
                  Download zip
                </Button>
                <Button size="sm" variant="subtle" onClick={() => fileInput.current?.click()}>
                  Verify upload
                </Button>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden-file"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setUploadError(null);
                    void verifyBundle(file);
                    event.target.value = '';
                  }}
                />
              </div>
            }
          >
            <p className="dim">
              The zip contains the run evidence, proof and hashes. Verification re-checks the signature,
              chain and file digests without trusting this server.
            </p>
            {uploadError && <p className="inline-error">{uploadError}</p>}
            {bundleVerify && (
              <div className={`result-block ${bundleVerify.valid ? 'ok' : 'bad'}`}>
                <div className="result-head">
                  <StatusDot tone={bundleVerify.valid ? 'good' : 'bad'} />
                  <strong>{bundleVerify.valid ? 'Bundle valid' : 'Bundle rejected'}</strong>
                  {bundleVerify.reason && <span className="dim">{bundleVerify.reason}</span>}
                </div>
                <KeyValue
                  columns={3}
                  items={[
                    { key: 'score', value: bundleVerify.score ?? '—' },
                    {
                      key: 'signature',
                      value: bundleVerify.signature_ok ? 'valid' : 'invalid',
                      tone: bundleVerify.signature_ok ? 'good' : 'bad',
                    },
                    {
                      key: 'chain',
                      value: bundleVerify.chain_ok ? 'valid' : 'broken',
                      tone: bundleVerify.chain_ok ? 'good' : 'bad',
                    },
                    {
                      key: 'files',
                      value: bundleVerify.files_ok ? 'match' : 'mismatch',
                      tone: bundleVerify.files_ok ? 'good' : 'bad',
                    },
                    { key: 'nodes', value: bundleVerify.node_count },
                    { key: 'checks', value: bundleVerify.checks },
                  ]}
                />
              </div>
            )}
            <p className="meta-line">
              run cost {formatCost(activeRun.cost_usd)} · {activeRun.tokens.toLocaleString()} tokens · finished{' '}
              {formatDate(activeRun.finished_at)}
            </p>
          </Panel>

          <Panel
            index="04"
            title="Audit events"
            flush
            actions={<span className="panel-note mono">{audit?.events.length ?? 0} rows</span>}
          >
            {!audit || audit.events.length === 0 ? (
              <div className="panel-inner">
                <Empty title="No audit rows">
                  Reload the chain. A run writes rows as nodes move, so early runs may only have a few.
                </Empty>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Seq</th>
                      <th>Type</th>
                      <th>Node</th>
                      <th>Hash</th>
                      <th>Prev</th>
                      <th>Time</th>
                      <th>Payload</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.events.map((event) => (
                      <tr key={event.seq}>
                        <td className="mono">{String(event.seq).padStart(4, '0')}</td>
                        <td>
                          <Badge tone={toneForStatus(event.type)}>{event.type}</Badge>
                        </td>
                        <td className="mono dim">{event.node_key ?? '—'}</td>
                        <td className="mono hash">{event.hash.slice(0, 12)}</td>
                        <td className="mono hash dim">{event.prev_hash.slice(0, 12)}</td>
                        <td className="mono dim">{formatTime(event.ts)}</td>
                        <td>
                          <details>
                            <summary className="mini">inspect</summary>
                            <pre className="doc small">{JSON.stringify(event.payload, null, 2)}</pre>
                          </details>
                        </td>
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
