'use client';

import { useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import {
  Badge,
  Button,
  Empty,
  KeyValue,
  Panel,
  ViewHead,
  formatCost,
  formatMs,
  formatTime,
  toneForStatus,
} from './ui';

export default function IntegrationsView() {
  const {
    meta,
    mode,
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
  const serviceProviders = providers.filter((provider) => provider.kind !== 'llm');
  const liveLlm = llmProviders.filter((provider) => provider.status === 'live');
  const canManage = mode === 'db';

  return (
    <div className="view">
      <ViewHead
        code="03 / INTEGRATIONS"
        title="Models and APIs"
        description="Ollama is the default self-host model. Cloud keys are optional. Every fallback is visible, and a missing key never fakes a live call."
        aside={
          <div className="head-badges">
            <Badge tone={liveLlm.length > 0 ? 'good' : 'muted'}>
              llm {meta?.llm.mode ?? '…'}
              {liveLlm.length === 0 ? ' · no live provider' : ''}
            </Badge>
            <Badge tone={meta?.llm.ollama_configured ? 'good' : 'muted'}>
              ollama {meta?.llm.ollama_configured ? meta.llm.ollama_model : 'off'}
            </Badge>
          </div>
        }
      />

      <Panel index="01" title="LLM router" actions={<span className="panel-note mono">ollama → gemini → groq → openrouter → template</span>}>
        <div className="llm-grid">
          <div className="llm-card">
            <p className="kicker">Mode</p>
            <p className="big-inline">{meta?.llm.mode ?? '—'}</p>
            <p className="dim">Server-side setting: <code>LLM_MODE</code></p>
          </div>
          <div className="llm-card">
            <p className="kicker">Ollama</p>
            <p className="big-inline">
              {meta?.llm.ollama_configured ? meta.llm.ollama_model : 'not configured'}
            </p>
            <p className="dim">
              {meta?.llm.ollama_configured
                ? 'Endpoint configured via OLLAMA_BASE_URL. Run a provider test below to verify it.'
                : 'Start Ollama and set OLLAMA_BASE_URL to use a local model.'}
            </p>
          </div>
          <div className="llm-card">
            <p className="kicker">Live calls</p>
            <p className="big-inline">
              {meta?.llm.live ? (liveLlm.length > 0 ? 'enabled' : 'no live provider') : 'disabled'}
            </p>
            <p className="dim">
              {liveLlm.length > 0
                ? 'At least one provider is configured; every call still labels its source.'
                : 'Template output stays deterministic and labelled until a provider responds.'}
            </p>
          </div>
        </div>

        {mode !== 'db' && (
          <div className="banner inline">
            Provider keys and usage need Postgres. The model router itself reports its mode above.
          </div>
        )}

        <div className="table-wrap">
          {llmProviders.length === 0 ? (
            <Empty title="No provider data">
              {canManage ? 'Refresh to load the router table.' : 'Connect Postgres to manage keys.'}
            </Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Status</th>
                  <th>Key</th>
                  <th>Models</th>
                  <th>Latency</th>
                  <th>Usage</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {llmProviders.map((provider) => {
                  const test = providerTests[provider.name];
                  const local = provider.name === 'ollama';
                  return (
                    <tr key={provider.name}>
                      <td>
                        <strong>{provider.name}</strong>
                        <div className="dim">
                          fallback → {provider.fallback ?? 'template'}
                        </div>
                      </td>
                      <td>
                        <Badge tone={toneForStatus(provider.status)}>{provider.status}</Badge>
                        {provider.simulated && <div className="dim tiny">simulated</div>}
                      </td>
                      <td className="mono dim">
                        {local
                          ? 'local endpoint'
                          : provider.has_key
                            ? `…${provider.key_last4 ?? '****'}`
                            : 'none'}
                      </td>
                      <td className="mono dim">{provider.models.join(', ') || '—'}</td>
                      <td className="mono dim">{provider.latency_ms === null ? '—' : formatMs(provider.latency_ms)}</td>
                      <td className="mono dim">
                        {provider.quota_limit ? `${provider.quota_used}/${provider.quota_limit}` : provider.quota_used}
                      </td>
                      <td className="cell-actions">
                        <div className="row-actions">
                          <Button
                            size="sm"
                            variant="subtle"
                            loading={busy === `provider:${provider.name}`}
                            onClick={() => void testProvider(provider.name)}
                          >
                            Test
                          </Button>
                          {!local && provider.has_key && (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={busy === `key:${provider.name}`}
                              onClick={() => void deleteProviderKey(provider.name)}
                            >
                              Revoke
                            </Button>
                          )}
                          {!local && !provider.has_key && (
                            <button
                              type="button"
                              className="mini"
                              onClick={() =>
                                setShowKey((prev) => ({ ...prev, [provider.name]: !prev[provider.name] }))
                              }
                            >
                              {showKey[provider.name] ? 'close' : 'add key'}
                            </button>
                          )}
                        </div>
                        {test && (
                          <p className={`test-note ${test.ok ? 'ok' : 'bad'}`}>
                            {test.ok ? 'ok' : 'fail'} · {test.note}
                            {test.simulated ? ' (simulated)' : ''}
                          </p>
                        )}
                        {!local && !provider.has_key && showKey[provider.name] && (
                          <div className="key-row">
                            <input
                              className="input"
                              type="password"
                              autoComplete="off"
                              placeholder={`${provider.name} API key`}
                              value={drafts[provider.name] ?? ''}
                              onChange={(event) =>
                                setDrafts((prev) => ({ ...prev, [provider.name]: event.target.value }))
                              }
                            />
                            <Button
                              size="sm"
                              variant="primary"
                              loading={busy === `key:${provider.name}`}
                              onClick={() => {
                                void saveProviderKey(provider.name, drafts[provider.name] ?? '').then(() => {
                                  setDrafts((prev) => ({ ...prev, [provider.name]: '' }));
                                  setShowKey((prev) => ({ ...prev, [provider.name]: false }));
                                });
                              }}
                            >
                              Store
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Panel>

      <div className="split">
        <Panel
          index="02"
          title="API mesh"
          actions={
            <Button size="sm" variant="subtle" onClick={() => void loadApis()} disabled={!canManage}>
              Reload
            </Button>
          }
        >
          {apis.length === 0 ? (
            <Empty title="No API slots loaded">
              {canManage ? 'Reload the mesh to see the ten free-tier slots.' : 'Connect Postgres to read the mesh.'}
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Status</th>
                    <th>Fallback</th>
                    <th>Latency</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {apis.map((slot) => {
                    const test = apiTests[slot.name];
                    const down = slot.status === 'down';
                    return (
                      <tr key={slot.name}>
                        <td>
                          <strong>{slot.name}</strong>
                          <div className="dim tiny">{slot.purpose ?? '—'}</div>
                          {test && (
                            <p className={`test-note ${test.ok ? 'ok' : 'bad'}`}>
                              {test.note}
                              {test.simulated ? ' (simulated)' : ''}
                            </p>
                          )}
                        </td>
                        <td>
                          <Badge tone={toneForStatus(slot.status)}>{slot.status}</Badge>
                        </td>
                        <td className="dim">{slot.fallback ?? '—'}</td>
                        <td className="mono dim">{slot.latency_ms === null ? '—' : formatMs(slot.latency_ms)}</td>
                        <td className="cell-actions">
                          <div className="row-actions">
                            <Button
                              size="sm"
                              variant="subtle"
                              loading={busy === `api:${slot.name}`}
                              onClick={() => void testApi(slot.name)}
                            >
                              Test
                            </Button>
                            {down ? (
                              <Button
                                size="sm"
                                loading={busy === `api:${slot.name}`}
                                onClick={() => void restoreApi(slot.name)}
                              >
                                Restore
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="danger"
                                loading={busy === `api:${slot.name}`}
                                onClick={() => void killApi(slot.name)}
                              >
                                Kill
                              </Button>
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

        <Panel
          index="03"
          title="Usage"
          actions={
            <Button
              size="sm"
              variant="subtle"
              onClick={() => {
                void loadProviders();
                void loadUsage();
              }}
              disabled={!canManage}
            >
              Refresh
            </Button>
          }
        >
          {!usage ? (
            <Empty title="No usage data">
              Recorded calls appear here. Demo mode records zero-cost template calls.
            </Empty>
          ) : (
            <>
              <KeyValue
                columns={3}
                items={[
                  { key: 'period', value: usage.period },
                  { key: 'tokens in', value: usage.tokens_in.toLocaleString() },
                  { key: 'tokens out', value: usage.tokens_out.toLocaleString() },
                  { key: 'cost', value: formatCost(usage.cost_usd) },
                  {
                    key: 'source',
                    value: usage.simulated ? 'simulated' : 'live',
                    tone: usage.simulated ? 'warn' : 'good',
                  },
                ]}
              />
              {usage.by_model.length > 0 ? (
                <div className="table-wrap">
                  <table className="table compact">
                    <thead>
                      <tr>
                        <th>Model</th>
                        <th>Calls</th>
                        <th>In</th>
                        <th>Out</th>
                        <th>Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.by_model.map((row) => (
                        <tr key={`${row.provider}-${row.model}`}>
                          <td>
                            <strong>{row.model}</strong>
                            <div className="dim tiny">{row.provider}</div>
                          </td>
                          <td className="mono">{row.calls}</td>
                          <td className="mono dim">{row.tokens_in.toLocaleString()}</td>
                          <td className="mono dim">{row.tokens_out.toLocaleString()}</td>
                          <td className="mono">{formatCost(row.cost_usd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="dim">No per-model usage in this period.</p>
              )}
            </>
          )}
        </Panel>
      </div>

      <Panel index="04" title="Service slots" actions={<span className="panel-note mono">configuration, not proof</span>}>
        {serviceProviders.length === 0 ? (
          <Empty title="No service rows">
            Service slots describe what is wired. They do not prove dashboard rules.
          </Empty>
        ) : (
          <div className="service-grid">
            {serviceProviders.map((provider) => (
              <div className="service-card" key={provider.name}>
                <div className="service-top">
                  <strong>{provider.name}</strong>
                  <Badge tone={toneForStatus(provider.status)}>{provider.status}</Badge>
                </div>
                <p className="dim">{provider.models.join(', ') || 'single endpoint'}</p>
                <p className="mono tiny dim">
                  key {provider.has_key ? `…${provider.key_last4 ?? '****'}` : 'server env'}
                </p>
                <p className="mono tiny dim">
                  last call {formatTime(provider.last_call_at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
