'use client';

import { Handle, Position, type NodeProps } from '@xyflow/react';

const colors: Record<string, string> = {
  queued: '#6e6e6e', running: '#3794ff', passed: '#89d185', failed: '#f14c4c', blocked: '#cca700',
};
const bg: Record<string, string> = {
  queued: '#2d2d2d', running: '#1e2a3a', passed: '#1e2d22', failed: '#2d1f1f', blocked: '#2d2a1a',
};

export default function BuildNode({ data, selected }: NodeProps) {
  const d = data as { label: string; status: string; detail: string; kind: string; ms?: number };
  const c = colors[d.status] || colors.queued;
  return (
    <div style={{
      width: 220,
      background: bg[d.status] || '#2d2d2d',
      border: `1px solid ${selected ? '#007acc' : c}`,
      borderRadius: 8,
      boxShadow: selected ? '0 0 0 1px #007acc' : '0 2px 8px rgba(0,0,0,.35)',
      overflow: 'hidden',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    }}>
      <Handle type="target" position={Position.Left} style={{ width: 9, height: 9, background: '#1e1e1e', border: `2px solid ${c}` }} />
      <div style={{ padding: '10px 12px 8px', borderBottom: '1px solid #3c3c3c', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: 99, background: c, boxShadow: d.status === 'running' ? `0 0 0 4px ${c}33` : 'none' }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: '#e5e5e5' }}>{d.label}</span>
        <span style={{ marginLeft: 'auto', fontSize: 10, color: '#8a8a8a', fontFamily: 'ui-monospace, Menlo, monospace' }}>{d.kind}</span>
      </div>
      <div style={{ padding: '8px 12px', fontSize: 11, color: '#b8b8b8', lineHeight: 1.5, minHeight: 38 }}>
        {d.detail}
      </div>
      <div style={{ padding: '0 12px 10px', fontSize: 10, color: c, fontFamily: 'ui-monospace, Menlo, monospace' }}>
        {d.status}{d.ms ? ` · ${d.ms}ms` : ''}
      </div>
      <Handle type="source" position={Position.Right} style={{ width: 9, height: 9, background: '#1e1e1e', border: `2px solid ${c}` }} />
    </div>
  );
}
