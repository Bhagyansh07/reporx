'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useWorkspace } from '../lib/workspace';
import type { ViewKey } from '../lib/types';
import { API_BASE } from '../lib/api';
import { Badge, Button, StatusDot, formatTime, toneForStatus } from './ui';

const NAV: Array<{ key: ViewKey; code: string; label: string; sub: string }> = [
  { key: 'build', code: '01', label: 'Build', sub: 'brief to proof' },
  { key: 'projects', code: '02', label: 'Projects', sub: 'workspace + imports' },
  { key: 'integrations', code: '03', label: 'Integrations', sub: 'models + APIs' },
  { key: 'security', code: '04', label: 'Security', sub: 'gate + isolation' },
  { key: 'audit', code: '05', label: 'Audit', sub: 'chain + bundle' },
];

function edgeSummary(edge: Record<string, unknown>): { enabled: number; total: number } {
  const keys = ['turnstile', 'ai_gateway', 'r2', 'origin_lock', 'access'];
  let enabled = 0;
  for (const key of keys) {
    const value = edge[key];
    if (value && typeof value === 'object' && (value as { enabled?: boolean }).enabled) {
      enabled += 1;
    }
  }
  return { enabled, total: keys.length };
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span className="brand-text">
        <strong>RepoRx</strong>
        <small>build operations</small>
      </span>
    </div>
  );
}

function BootScreen() {
  const { bootstrap, error, meta } = useWorkspace();
  return (
    <div className="boot">
      <div className="boot-panel">
        <Brand />
        <div className="boot-lines" aria-live="polite">
          <p>
            <span className="boot-ok">[ok]</span> api target <code>{API_BASE || 'same-origin'}</code>
          </p>
          <p>
            <span className="boot-ok">[ok]</span> {meta ? `config v${meta.version} / ${meta.env}` : 'reading /api/meta/config'}
          </p>
          <p>
            <span className="boot-ok">[ok]</span> demo identity + membership
          </p>
          <p>
            <span className="boot-wait">[..]</span> hydrating workspace
            <span className="boot-cursor" />
          </p>
        </div>
        {error && (
          <>
            <p className="boot-error">{error}</p>
            <div className="boot-actions">
              <Button variant="primary" onClick={() => void bootstrap()}>
                Retry connection
              </Button>
            </div>
            <div className="boot-help">
              <p>Start the API from the repo root:</p>
              <pre>{'cd backend\npython run_dev.py'}</pre>
              <p>For the single-URL build run `docker compose up --build`.</p>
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
        <h1>{demoMode ? 'Demo sign-in could not start' : 'Authentication required'}</h1>
        <p className="auth-copy">
          {demoMode
            ? 'This deployment runs in demo mode, but the local token could not be minted. Check the API logs and retry.'
            : 'This deployment has demo mode disabled. Paste a Supabase access token to enter your own workspace.'}
        </p>
        {error && <p className="boot-error">{error}</p>}
        {demoMode ? (
          <div className="boot-actions">
            <Button variant="primary" onClick={() => void bootstrap()} loading={busy === 'auth'}>
              Retry demo sign-in
            </Button>
          </div>
        ) : (
          <div className="auth-form">
            <label className="field-label" htmlFor="access-token">
              Supabase access token
            </label>
            <textarea
              id="access-token"
              className="input textarea"
              rows={4}
              value={raw}
              spellCheck={false}
              placeholder="eyJhbGciOi..."
              onChange={(event) => setRaw(event.target.value)}
            />
            <Button
              variant="primary"
              disabled={raw.trim().length < 20}
              loading={busy === 'auth'}
              onClick={() => void signInWithToken(raw)}
            >
              Use token
            </Button>
            <p className="field-hint">
              The token is held in memory for this tab only. Tenant and role are resolved from
              memberships, never from token claims.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function TopBar() {
  const { user, tenant, meta, busy, refreshAll, resetDemo, signOut, mode } = useWorkspace();
  return (
    <header className="topbar">
      <Brand />
      <div className="topbar-divider" aria-hidden="true" />
      <div className="topbar-context">
        <span className="kicker">Workspace</span>
        <strong>{tenant?.name ?? 'Connecting'}</strong>
        <Badge tone={mode === 'db' ? 'good' : 'warn'}>{mode === 'db' ? 'postgres' : 'zero-key'}</Badge>
      </div>
      <div className="topbar-right">
        <a className="topbar-link" href="/api/docs" target="_blank" rel="noreferrer">
          api docs
        </a>
        <Button size="sm" variant="subtle" onClick={() => void refreshAll()} loading={busy === 'refresh'}>
          Refresh
        </Button>
        <div className="identity">
          <div className="identity-main">
            <span>{user?.display_name ?? user?.email ?? 'demo operator'}</span>
            <small>
              {user?.role ?? 'owner'}
              {user?.demo ? ' · demo' : ''}
            </small>
          </div>
          {user?.demo ? (
            <button
              type="button"
              className="identity-action"
              title="Create a fresh demo workspace for this browser"
              onClick={resetDemo}
            >
              reset
            </button>
          ) : (
            <button type="button" className="identity-action" onClick={signOut}>
              exit
            </button>
          )}
        </div>
      </div>
      {meta?.demo_mode && <span className="demo-flag">DEMO</span>}
    </header>
  );
}

function StatusStrip() {
  const { health, meta, activeRun, runs } = useWorkspace();
  const db = health?.database ?? 'unknown';
  const edge = meta ? edgeSummary(meta.edge) : { enabled: 0, total: 5 };
  const llm = meta?.llm;
  return (
    <div className="status-strip" role="status">
      <span className="status-item">
        <StatusDot tone={health?.status === 'ok' ? 'good' : 'bad'} />
        API {health?.status ?? 'unknown'}
      </span>
      <span className="status-item">
        <StatusDot tone={db === 'ok' ? 'good' : db === 'not_configured' ? 'warn' : 'bad'} />
        DB {db === 'not_configured' ? 'not configured' : db}
      </span>
      <span className="status-item" title="LLM order: Ollama, then cloud keys, then deterministic template.">
        <StatusDot tone={llm?.live ? 'good' : 'muted'} />
        Model {llm ? `${llm.mode}${llm.ollama_configured ? ` / ${llm.ollama_model}` : ''}` : 'unknown'}
      </span>
      <span
        className="status-item"
        title="Configured here, not proof of dashboard WAF or Access rules. Capture evidence before claiming them."
      >
        <StatusDot tone={edge.enabled > 0 ? 'good' : 'muted'} />
        Edge {edge.enabled}/{edge.total} configured
      </span>
      <span className="status-item">
        <StatusDot tone={activeRun ? toneForStatus(activeRun.status) : 'muted'} pulse={activeRun?.status === 'running'} />
        Run {activeRun ? `${activeRun.status} / ${formatTime(activeRun.started_at)}` : 'idle'}
      </span>
      <span className="status-item status-spacer">History {runs.length}</span>
      <span className="status-item mono-dim">v{meta?.version ?? '0.0.0'}</span>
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
  const { status, mode, notice, dismissNotice, meta } = useWorkspace();

  if (status === 'loading' && mode === 'loading') return <BootScreen />;
  if (status === 'error' || mode === 'offline') return <BootScreen />;
  if (mode === 'auth') return <AuthGate />;

  return (
    <div className="shell">
      <TopBar />
      <StatusStrip />
      <div className="shell-body">
        <aside className="rail">
          <nav className="rail-nav" aria-label="Console views">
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
            <p className="kicker">Policy</p>
            <p>Zero keys required. Every simulated result is labelled. Unverified protection is never claimed.</p>
            <p className="mono-dim">API /api · v{meta?.version ?? '0.0.0'}</p>
          </div>
        </aside>
        <main className="main">{children}</main>
      </div>
      {notice && (
        <div className={`notice notice-${notice.kind}`} role="alert">
          <StatusDot tone={notice.kind === 'ok' ? 'good' : notice.kind === 'err' ? 'bad' : 'warn'} />
          <span>{notice.text}</span>
          <button type="button" onClick={dismissNotice} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
