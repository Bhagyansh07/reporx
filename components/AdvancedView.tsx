'use client';

import { useState } from 'react';
import AuditView from './AuditView';
import IntegrationsView from './IntegrationsView';
import SecurityView from './SecurityView';
import { Badge, Panel, ViewHead } from './ui';

type Tab = 'connections' | 'safety' | 'records';

const TABS: Array<{ key: Tab; label: string; note: string }> = [
  { key: 'connections', label: 'AI & Connections', note: 'Optional. Add Ollama or an API key if you want real AI.' },
  { key: 'safety', label: 'Safety checks', note: 'Optional. Extra checks for access and data safety.' },
  { key: 'records', label: 'Activity record', note: 'Optional. A detailed record of what the build did.' },
];

export default function AdvancedView() {
  const [tab, setTab] = useState<Tab>('connections');

  return (
    <div className="view">
      <ViewHead
        code="Advanced"
        title="Advanced settings"
        description="You do not need this for the normal demo. Use it only if you want to connect real AI, run safety checks, or see the detailed activity record."
        aside={<Badge tone="muted">Optional</Badge>}
      />

      <Panel title="Choose a section">
        <div className="segmented">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`seg-btn${tab === item.key ? ' active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              <span className="seg-label">{item.label}</span>
              <span className="seg-note">{item.note}</span>
            </button>
          ))}
        </div>
      </Panel>

      <div className="advanced-inner">
        {tab === 'connections' && <IntegrationsView embedded />}
        {tab === 'safety' && <SecurityView embedded />}
        {tab === 'records' && <AuditView embedded />}
      </div>
    </div>
  );
}
