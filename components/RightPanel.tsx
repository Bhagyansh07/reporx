'use client';

import { FREE_APIS } from '../lib/mock';
import type { FlowNode, Spec } from '../lib/types';

interface Props {
  spec: Spec | null;
  logs: string[];
  proof: boolean;
  mode: 'demo' | 'live';
  tampered: boolean;
  selectedNode: FlowNode | null;
  onTamper: () => void;
}

export default function RightPanel({ spec, logs, proof, mode, tampered, selectedNode, onTamper }: Props) {
  return (
    <aside className="right">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="card-title" style={{ margin: 0 }}>Run Status</span>
          <span className={`badge ${mode === 'live' ? 'good' : 'run'}`}>
            <span className="dot" />{mode}
          </span>
        </div>
        <div className="kv"><span>Proof gate</span><span className={`badge ${proof ? 'good' : 'warn'}`}>{proof ? 'PASSED' : 'PENDING'}</span></div>
        <div className="kv"><span>Audit chain</span><span className={`badge ${tampered ? 'bad' : 'good'}`}>{tampered ? 'BROKEN' : 'VALID'}</span></div>
      </div>

      {selectedNode && (
        <div className="card" style={{ borderColor: '#A7D7D1', background: '#F7FCFB' }}>
          <div className="card-title">Node Inspector</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{selectedNode.label}</div>
          <div style={{ marginTop: 6 }}><span className={`badge ${selectedNode.status === 'passed' ? 'good' : selectedNode.status === 'running' ? 'run' : selectedNode.status === 'failed' ? 'bad' : selectedNode.status === 'blocked' ? 'warn' : ''}`}>{selectedNode.status}</span></div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>{selectedNode.detail}</div>
          <div className="label" style={{ marginTop: 10 }}>Output</div>
          <pre style={{ margin: 0, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11, lineHeight: 1.6, background: '#FFFFFF', border: '1px solid #DCEBE8', borderRadius: 8, padding: 10, whiteSpace: 'pre-wrap', color: '#374151' }}>{selectedNode.output || 'No output yet.'}</pre>
        </div>
      )}

      <div className="card">
        <div className="card-title">Readiness</div>
        {spec ? (
          <>
            <div><span className="score">{spec.readiness}</span><span className="muted" style={{ fontSize: 16, marginLeft: 4 }}>/ 100</span></div>
            <div className="score-bar"><div className="score-fill" style={{ width: `${spec.readiness}%` }} /></div>
            <div className="kv"><span>App</span><b style={{ color: '#374151' }}>{spec.app}</b></div>
            <div className="kv"><span>Screens</span><span>{spec.screens.length}</span></div>
            <div className="kv"><span>Entities</span><span>{spec.entities.length}</span></div>
            <div className="kv"><span>Risks flagged</span><span>{spec.risks.length}</span></div>
            <div style={{ marginTop: 10, fontSize: 12, color: '#5B6572' }}><b>Screens:</b> {spec.screens.join(', ')}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: '#5B6572' }}><b>Entities:</b> {spec.entities.join(', ')}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: '#5B6572' }}><b>Risks:</b> {spec.risks.join(', ')}</div>
          </>
        ) : <div className="muted" style={{ fontSize: 12 }}>Run workflow to generate spec.</div>}
      </div>

      <div className="card">
        <div className="card-title">API Mesh (10)</div>
        {FREE_APIS.map((a, i) => (
          <div key={a.name} className="kv">
            <span>{i + 1}. {a.name} <span className="muted">· {a.use}</span></span>
            <span className={`badge ${i < 4 ? 'good' : 'warn'}`} style={{ padding: '2px 8px' }}>{i < 4 ? 'live' : 'fallback'}</span>
          </div>
        ))}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="card-title" style={{ margin: 0 }}>Audit Chain</span>
          <button className={`btn ${tampered ? 'btn-danger' : ''}`} onClick={onTamper} style={{ padding: '5px 10px', fontSize: 12 }}>
            {tampered ? 'Restore' : 'Tamper Test'}
          </button>
        </div>
        <div style={{ marginTop: 10 }}>
          {['evt_014  00af.. → 91c2..', 'evt_015  91c2.. → b44d..', 'evt_016  b44d.. → 7e10..'].map((row, i) => (
            <div key={i} className={`chain-row ${tampered && i === 1 ? 'bad' : ''}`}>{tampered && i === 1 ? 'evt_015  91c2.. → TAMPERED' : row}</div>
          ))}
          <div style={{ marginTop: 8 }} className={`badge ${tampered ? 'bad' : 'good'}`}>
            {tampered ? 'CHAIN BROKEN' : 'CHAIN VALID'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Execution Log</div>
        <div className="log">
          {logs.length ? logs.map((l, i) => <div key={i} className="log-line">{l}</div>) : <span className="muted">[idle] waiting for Execute Workflow...</span>}
        </div>
      </div>
    </aside>
  );
}
