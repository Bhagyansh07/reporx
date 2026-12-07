'use client';

import { useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  Panel,
  ViewHead,
  formatCost,
  formatMs,
  formatTime,
  toneForStatus,
} from './ui';

export default function IntegrationsView({ embedded = false }: { embedded?: boolean }) {
  const {
    meta,
    providers,
    apis,
    usage,
    providerTests,
    apiTests,
    busy,
    testProvider,
    saveProviderKey,
    deleteProviderKey,
    testApi,
    killApi,
    restoreApi,
    loadProviders,
    loadApis,
    loadUsage,
  } = useWorkspace();

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});

  const llmProviders = providers.filter((provider) => provider.kind === 'llm');
  const liveLlm = llmProviders.filter((provider) => provider.status === 'live');

  const content = (
    <div className={embedded ? 'view embedded' : 'view'}>
      {!embedded && (
        <ViewHead
          code="Advanced"
          title="AI and connections"
          description="RepoRx works in demo mode without any key. Add a local Ollama model or a cloud key only if you want real AI output."
          aside={
            <>
              <Badge tone={llmProviders.some((p) => p.status === 'live') ? 'good' : 'muted'}>
                {liveLlm.length} real AI connection{liveLlm.length === 1 ? '' : 's'}
              </Badge>
              <Button
                size="sm"
                variant="subtle"
                onClick={() => void Promise.all([loadProviders(), loadApis(), loadUsage()])}
                loading={busy === 'providers' || busy === 'apis' || busy === 'usage'}
              >
                Refresh
              </Button>
            </>
          }
        />
      )}

      {embedded && (
        <div className="section-inline-head">
          <div>
            <h2>AI and connections</h2>
            <p>Demo works without keys. Add a real AI only if you want it.</p>
          </div>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => void Promise.all([loadProviders(), loadApis(), loadUsage()])}
            loading={busy === 'providers' || busy === 'apis' || busy === 'usage'}
          >
            Refresh
          </Button>
        </div>
      )}

      <Panel
        title="AI options"
        actions={<Badge tone="neutral">order: Local Ollama, then cloud, then demo</Badge>}
      >
        <p className="panel-note">
          <strong>You do not need to set this up.</strong> The demo plan works right now. Ollama is for local/private AI. Cloud keys are optional.
        </p>
        {llmProviders.length === 0 ? (
          <Empty title="AI info not available">The server did not report AI options.</Empty>
        ) : (
          <div className="llm-grid">
            {llmProviders.map((provider: any) => {
              const id = String(provider.name ?? provider.id ?? '');
              const test = (providerTests as any)[id];
              const draft = drafts[id] ?? '';
              const isOllama = id === 'ollama';
              const status = String(provider.status ?? 'unconfigured');
              const statusLabel = status === 'live' ? 'ready' : status === 'configured' ? 'set up' : 'not set up';
              const modelLabel = Array.isArray(provider.models) ? provider.models[0] : (provider.model ?? provider.base_url ?? 'default');
              const configured = Boolean(provider.has_key ?? provider.configured ?? (status !== 'unconfigured' && status !== 'mock'));
              return (
                <div className={`llm-card${status === 'live' ? ' active' : ''}`} key={id}>
                  <div className="llm-top">
                    <div>
                      <p className="kicker">{isOllama ? 'Local AI' : 'Cloud AI'}</p>
                      <h3>{provider.name ?? id}</h3>
                    </div>
                    <Badge tone={toneForStatus(status)}>{statusLabel}</Badge>
                  </div>

                  <dl className="llm-meta">
                    <div><dt>Type</dt><dd>{provider.kind ?? (isOllama ? 'local' : 'cloud')}</dd></div>
                    <div><dt>Model / setup</dt><dd className="mono">{modelLabel || 'default'}</dd></div>
                    <div><dt>Last check</dt><dd>{provider.last_call_at ? formatTime(provider.last_call_at) : 'not checked'}</dd></div>
                  </dl>

                  {!isOllama && (
                    <div className="field">
                      <label className="field-label" htmlFor={`key-${id}`}>API key (optional)</label>
                      <div className="key-row">
                        <input
                          id={`key-${id}`}
                          className="input"
                          type={showKey[id] ? 'text' : 'password'}
                          value={draft}
                          spellCheck={false}
                          autoComplete="off"
                          placeholder={configured ? 'Saved. Enter a new key to replace.' : `Paste ${provider.name ?? id} key`}
                          onChange={(event) => setDrafts((current) => ({ ...current, [id]: event.target.value }))}
                        />
                        <Button size="sm" variant="subtle" onClick={() => setShowKey((current) => ({ ...current, [id]: !current[id] }))}>
                          {showKey[id] ? 'Hide' : 'Show'}
                        </Button>
                      </div>
                    </div>
                  )}

                  {isOllama && (
                    <p className="meta-line">
                      {status === 'live' || configured ? 'Ollama is available for this app.' : 'Ollama was not found. The demo plan still works.'}
                    </p>
                  )}

                  <div className="actions wrap">
                    <Button size="sm" variant="subtle" onClick={() => void testProvider(id)} loading={busy === `provider:${id}`}>
                      Test connection
                    </Button>
                    {!isOllama && (
                      <>
                        <Button size="sm" variant="primary" disabled={draft.trim().length < 4}
                          onClick={async () => { await saveProviderKey(id, draft); setDrafts((current) => ({ ...current, [id]: '' })); }}
                          loading={busy === `key:${id}`}>
                          Save key
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!configured} onClick={() => void deleteProviderKey(id)} loading={busy === `key:${id}`}>
                          Remove
                        </Button>
                      </>
                    )}
                  </div>

                  {test && (
                    <div className="banner dim">
                      <strong className={test.ok ? 'tone-good' : 'tone-bad'}>{test.ok ? 'Connection OK' : 'Connection failed'}</strong>
                      <span> - {(test as any).note ?? (test as any).error ?? (test.latency_ms ? `${Math.round(test.latency_ms)} ms` : (test as any).status ?? '')}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title="Other connections (optional)"
        actions={<Badge tone="muted">{apis.length} items</Badge>}
      >
        <p className="panel-note">
          These are extra service connections the build system can use. For normal demo use, you can ignore this.
        </p>
        {apis.length === 0 ? (
          <Empty title="No extra connections">Nothing to show.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Type</th>
                  <th>Last check</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {apis.map((slot: any) => {
                  const id = String(slot.name ?? slot.id ?? '');
                  const test = (apiTests as any)[id];
                  const isKilled = Boolean(slot.killed ?? slot.kill_switch);
                  const status = String(slot.status ?? 'unconfigured');
                  const label = isKilled ? 'turned off' : status === 'live' ? 'ready' : status === 'unconfigured' ? 'not set up' : status;
                  return (
                    <tr key={id}>
                      <td>
                        <div className="cell-title">
                          <span className="name">{slot.name ?? id}</span>
                          <span className="cell-sub mono">{slot.purpose ?? id}</span>
                        </div>
                      </td>
                      <td><Badge tone={isKilled ? 'bad' : toneForStatus(status)}>{label}</Badge></td>
                      <td className="mono dim">{slot.kind ?? 'service'}</td>
                      <td className="mono dim">{test ? `${test.ok ? 'ok' : 'failed'} ${formatMs(test.latency_ms)}` : (slot.last_call_at ? formatTime(slot.last_call_at) : 'not checked')}</td>
                      <td>
                        <div className="row-actions">
                          <button type="button" className="table-action" onClick={() => void testApi(id)}>
                            {busy === `api:${id}` ? 'Testing...' : 'Test'}
                          </button>
                          {isKilled ? (
                            <button type="button" className="table-action" onClick={() => void restoreApi(id)}>
                              {busy === `api:${id}` ? 'Saving...' : 'Turn on'}
                            </button>
                          ) : (
                            <button type="button" className="table-action danger" onClick={() => void killApi(id)}>
                              {busy === `api:${id}` ? 'Saving...' : 'Turn off'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid-two">
        <Panel title="Usage (this project)">
          {!usage ? (
            <Empty title="No usage yet">Usage appears after AI or build activity.</Empty>
          ) : (
            <div className="usage-grid">
              <div className="stat"><span className="stat-label">Tokens in</span><span className="stat-value small">{(usage as any).tokens_in ?? (usage as any).totals?.tokens ?? 0}</span></div>
              <div className="stat"><span className="stat-label">Tokens out</span><span className="stat-value small">{(usage as any).tokens_out ?? 0}</span></div>
              <div className="stat"><span className="stat-label">Estimated cost</span><span className="stat-value small">{formatCost((usage as any).cost_usd ?? (usage as any).totals?.cost_usd ?? 0)}</span></div>
              <div className="stat"><span className="stat-label">Calls</span><span className="stat-value small">{((usage as any).by_model ?? []).reduce((n: number, m: any) => n + (m.calls ?? 0), 0)}</span></div>
            </div>
          )}
        </Panel>

        <Panel title="App status">
          <dl className="kv">
            <div className="kv-item"><dt>App version</dt><dd className="mono">{meta?.version ?? '0.0.0'}</dd></div>
            <div className="kv-item"><dt>Mode</dt><dd>{meta?.demo_mode ? 'Demo (no setup needed)' : 'Real workspace'}</dd></div>
            <div className="kv-item"><dt>Data</dt><dd>{meta?.features.database ? 'Saved in database' : 'Local demo'}</dd></div>
            <div className="kv-item"><dt>AI</dt><dd>{meta?.llm.live ? `Real AI (${meta.llm.mode})` : 'Demo plan (no AI key)'}</dd></div>
          </dl>
        </Panel>
      </div>
    </div>
  );

  return content;
}
