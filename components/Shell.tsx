'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from '../lib/workspace';
import type { ViewKey } from '../lib/types';
import { API_BASE } from '../lib/api';
import { Badge, Button, StatusDot, formatTime, toneForStatus } from './ui';

const NAV: Array<{ key: ViewKey; code: string; label: string; sub: string }> = [
  { key: 'overview', code: '1', label: 'Overview', sub: 'project state and evidence' },
  { key: 'projects', code: '2', label: 'Projects', sub: 'import repo/zip, manage runs' },
  { key: 'architecture', code: '3', label: 'Architecture', sub: 'graph, routes, models, deps' },
  { key: 'security', code: '4', label: 'Security & Quality', sub: 'real scanners, findings, policy' },
  { key: 'ai_review', code: '5', label: 'AI Review & Fix', sub: 'context-grounded review' },
  { key: 'runtime', code: '6', label: 'Runtime', sub: 'traces only when ingested' },
  { key: 'history', code: '7', label: 'History & Reports', sub: 'runs, scans, exports' },
  { key: 'integrations', code: '8', label: 'Integrations', sub: 'GitHub/LLM/MCP/OTel status' },
];

function Brand() {
  return (
    <a className="brand" href="/" style={{textDecoration:'none', color:'inherit'}}>
      <span className="brand-mark" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span className="brand-text">
        <strong>RepoRx</strong>
        <small>idea to build report</small>
      </span>
    </a>
  );
}

function BootScreen() {
  const { bootstrap, error, meta } = useWorkspace();
  return (
    <div className="boot">
      <div className="boot-panel">
        <Brand />
        <div className="boot-lines" aria-live="polite">
          <p><span className="boot-ok">ok</span> api target <code>{API_BASE || 'same-origin'}</code></p>
          <p><span className="boot-ok">ok</span> {meta ? `app v${meta.version} / ${meta.env}` : 'loading app config'}</p>
          <p><span className="boot-ok">ok</span> preparing demo workspace</p>
          <p><span className="boot-wait">..</span> loading your workspace</p>
        </div>
        {error && (
          <>
            <p className="boot-error">{error}</p>
            <div className="boot-actions">
              <Button variant="primary" onClick={() => void bootstrap()}>
                Try again
              </Button>
            </div>
            <div className="boot-help">
              <p>Start the app server from the repo root:</p>
              <pre>{'cd backend\npython run_dev.py'}</pre>
              <p>Or run the full app with <code>docker compose up --build</code>.</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AuthGate() {
  const { meta, signInWithToken, bootstrap, busy, error } = useWorkspace();
  const [raw, setRaw] = useState('');
  const demoMode = meta?.demo_mode ?? true;

  return (
    <div className="boot">
      <div className="boot-panel auth-panel">
        <Brand />
        <h1>{demoMode ? 'Could not open the demo' : 'Sign in required'}</h1>
        <p className="auth-copy">
          {demoMode
            ? 'Demo mode is on, but the demo workspace could not be opened. Check that the server is running, then try again.'
            : 'Demo mode is off for this deployment. Paste a Supabase access token to open your workspace.'}
        </p>
        {error && <p className="boot-error">{error}</p>}
        {demoMode ? (
          <div className="boot-actions">
            <Button variant="primary" onClick={() => void bootstrap()} loading={busy === 'auth'}>
              Open demo
            </Button>
          </div>
        ) : (
          <div className="auth-form">
            <label className="field-label" htmlFor="access-token">
              Access token
            </label>
            <textarea
              id="access-token"
              className="input textarea"
              rows={4}
              value={raw}
              spellCheck={false}
              placeholder="Paste your access token"
              onChange={(event) => setRaw(event.target.value)}
            />
            <Button
              variant="primary"
              disabled={raw.trim().length < 20}
              loading={busy === 'auth'}
              onClick={() => void signInWithToken(raw)}
            >
              Continue
            </Button>
            <p className="field-hint">The token stays only in this browser tab.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function TopBar() {
  const { user, tenant, meta, busy, refreshAll, resetDemo, signOut, mode } = useWorkspace();
  const demo = Boolean(user?.demo || meta?.demo_mode);
  return (
    <header className="topbar">
      <Brand />
      <div className="topbar-divider" aria-hidden="true" />
      <div className="topbar-context">
        <span className="kicker">Your workspace</span>
        <strong>{tenant?.name ?? 'Loading workspace'}</strong>
        <Badge tone={mode === 'db' ? 'good' : 'warn'}>{mode === 'db' ? 'saved' : 'demo mode'}</Badge>
      </div>
      <div className="topbar-right">
        <Button size="sm" variant="subtle" onClick={() => void refreshAll()} loading={busy === 'refresh'}>
          Refresh
        </Button>
        <div className="identity">
          <div className="identity-main">
            <span>{user?.display_name ?? user?.email ?? 'Demo user'}</span>
            <small>{demo ? 'demo workspace' : (user?.role ?? 'member')}</small>
          </div>
          {demo ? (
            <button type="button" className="identity-action" title="Start a fresh demo workspace" onClick={resetDemo}>
              New demo
            </button>
          ) : (
            <button type="button" className="identity-action" onClick={signOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
      {demo && <span className="demo-flag">DEMO</span>}
    </header>
  );
}

function StatusStrip() {
  const { health, meta, activeRun } = useWorkspace();
  const db = health?.database ?? 'unknown';
  const llm = meta?.llm;
  const modelLabel = llm
    ? llm.live
      ? llm.mode === 'ollama'
        ? `Local AI (${llm.ollama_model})`
        : `Cloud AI (${llm.mode})`
      : 'Demo plan (no AI key needed)'
    : 'Checking...';

  return (
    <div className="status-strip" role="status">
      <span className="status-item">
        <StatusDot tone={health?.status === 'ok' ? 'good' : 'warn'} />
        App {health?.status === 'ok' ? 'ready' : 'starting'}
      </span>
      <span className="status-item">
        <StatusDot tone={db === 'ok' ? 'good' : db === 'not_configured' ? 'warn' : 'bad'} />
        Data {db === 'ok' ? 'saved' : db === 'not_configured' ? 'local demo' : 'issue'}
      </span>
      <span className="status-item" title="RepoRx works without an AI key. Add Ollama or a cloud key later for real AI output.">
        <StatusDot tone={llm?.live ? 'good' : 'muted'} />
        {modelLabel}
      </span>
      <span className="status-item">
        <StatusDot
          tone={activeRun ? toneForStatus(activeRun.status) : 'muted'}
          pulse={activeRun?.status === 'running'}
        />
        {activeRun ? `Last build: ${activeRun.status} (${formatTime(activeRun.started_at)})` : 'No build yet'}
      </span>
      <span className="status-item status-spacer mono-dim">v{meta?.version ?? '0.0.0'}</span>
    </div>
  );
}

export default function Shell({
  view,
  onNavigate,
  children,
}: {
  view: ViewKey;
  onNavigate: (view: ViewKey) => void;
  children: ReactNode;
}) {
  const { status, mode, notice, dismissNotice } = useWorkspace();

  if (status === 'loading' && mode === 'loading') return <BootScreen />;
  if (status === 'error' || mode === 'offline') return <BootScreen />;
  if (mode === 'auth') return <AuthGate />;

  return (
    <div className="shell">
      <TopBar />
      <StatusStrip />
      <div className="shell-body">
        <aside className="rail">
          <nav className="rail-nav" aria-label="Main views">
            {NAV.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`rail-item${view === item.key ? ' active' : ''}`}
                aria-current={view === item.key ? 'page' : undefined}
                onClick={() => onNavigate(item.key)}
              >
                <span className="rail-code">{item.code}</span>
                <span className="rail-text">
                  <strong>{item.label}</strong>
                  <small>{item.sub}</small>
                </span>
              </button>
            ))}
          </nav>
          <div className="rail-foot">
            <p className="kicker">How it works</p>
            <p>1. Write your app idea.</p>
            <p>2. Generate a simple plan.</p>
            <p>3. Run the build and get a report.</p>
            <p className="mono-dim">No AI key needed for demo.</p>
          </div>
        </aside>
        <main className="main">{children}</main>
      </div>
      {notice && (
        <div className={`notice notice-${notice.kind}`} role="alert">
          <StatusDot tone={notice.kind === 'ok' ? 'good' : notice.kind === 'err' ? 'bad' : 'warn'} />
          <span>{notice.text}</span>
          <button type="button" onClick={dismissNotice} aria-label="Dismiss">
            Close
          </button>
        </div>
      )}
    </div>
  );
}
