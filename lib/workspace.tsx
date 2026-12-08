'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { api, errorMessage, type RunAction } from './api';
import type {
  AnalyzeResult,
  ApiSlot,
  ApiTest,
  AuditOut,
  AuditVerify,
  BundleVerify,
  ChecksOut,
  Finding,
  Health,
  IsolationCheck,
  LogLine,
  MetaConfig,
  Project,
  ProofReport,
  Provider,
  ProviderKeyResult,
  ProviderTest,
  RlsResult,
  Run,
  RunNode,
  ScanResult,
  SecurityPolicy,
  SessionUser,
  SpecBundle,
  TamperOut,
  Tenant,
  UsageSummary,
} from './types';

const CLIENT_KEY = 'reporx.client_id';

export type WorkspaceMode = 'loading' | 'offline' | 'auth' | 'preview' | 'db';
export type BusyKey = string | null;
export type Notice = { kind: 'ok' | 'err' | 'info'; text: string } | null;

interface WorkspaceState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  mode: WorkspaceMode;
  meta: MetaConfig | null;
  health: Health | null;
  token: string | null;
  user: SessionUser | null;
  tenant: Tenant | null;
  projects: Project[];
  activeProjectId: string | null;
  activeProject: Project | null;
  runs: Run[];
  activeRunId: string | null;
  activeRun: Run | null;
  nodes: RunNode[];
  logs: LogLine[];
  proof: ProofReport | null;
  audit: AuditOut | null;
  auditVerify: AuditVerify | null;
  findings: Finding[];
  scan: ScanResult | null;
  providers: Provider[];
  apis: ApiSlot[];
  usage: UsageSummary | null;
  policy: SecurityPolicy | null;
  isolation: IsolationCheck | null;
  rls: RlsResult | null;
  spec: SpecBundle | null;
  specChecks: ChecksOut | null;
  analyze: AnalyzeResult | null;
  providerTests: Record<string, ProviderTest>;
  apiTests: Record<string, ApiTest>;
  bundleVerify: BundleVerify | null;
  notice: Notice;
  busy: BusyKey;
}

interface WorkspaceActions {
  bootstrap: () => Promise<void>;
  signInWithToken: (token: string) => Promise<void>;
  signOut: () => void;
  resetDemo: () => void;
  dismissNotice: () => void;
  refreshAll: () => Promise<void>;
  createProject: (name: string, template?: string | null) => Promise<Project | null>;
  removeProject: (projectId: string) => Promise<void>;
  selectProject: (projectId: string) => Promise<void>;
  generateSpec: (brief: string, template?: string | null) => Promise<void>;
  startRun: (brief: string, template?: string | null) => Promise<void>;
  refreshRun: () => Promise<void>;
  selectRun: (runId: string) => Promise<void>;
  runAction: (action: RunAction) => Promise<void>;
  loadAudit: () => Promise<void>;
  verifyAudit: () => Promise<void>;
  tamperAudit: (restore: boolean) => Promise<void>;
  loadFindings: () => Promise<void>;
  runScan: () => Promise<void>;
  updateFindingStatus: (id: string, status: string, reason?: string) => Promise<void>;
  guidedFix: (id: string, opts?: { apply?: boolean; run_tests?: string }) => Promise<any>;
  loadProviders: () => Promise<void>;
  loadApis: () => Promise<void>;
  loadUsage: () => Promise<void>;
  testProvider: (name: string) => Promise<void>;
  saveProviderKey: (name: string, key: string) => Promise<void>;
  deleteProviderKey: (name: string) => Promise<void>;
  testApi: (name: string) => Promise<void>;
  killApi: (name: string) => Promise<void>;
  restoreApi: (name: string) => Promise<void>;
  loadPolicy: () => Promise<void>;
  runIsolation: () => Promise<void>;
  runRls: () => Promise<void>;
  downloadBundle: () => Promise<void>;
  verifyBundle: (file: File) => Promise<void>;
}

type Workspace = WorkspaceState & WorkspaceActions;

const WorkspaceContext = createContext<Workspace | null>(null);

const TERMINAL = new Set(['passed', 'failed', 'blocked', 'cancelled']);

function getClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_KEY);
    if (existing && /^[A-Za-z0-9._-]{8,64}$/.test(existing)) return existing;
    const suffix =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const created = `web-${suffix}`.slice(0, 64);
    window.localStorage.setItem(CLIENT_KEY, created);
    return created;
  } catch {
    return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function projectName(brief: string): string {
  const clean = brief.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Untitled build';
  return clean.length > 52 ? `${clean.slice(0, 49).trimEnd()}...` : clean;
}

const initialState: WorkspaceState = {
  status: 'loading',
  error: null,
  mode: 'loading',
  meta: null,
  health: null,
  token: null,
  user: null,
  tenant: null,
  projects: [],
  activeProjectId: null,
  activeProject: null,
  runs: [],
  activeRunId: null,
  activeRun: null,
  nodes: [],
  logs: [],
  proof: null,
  audit: null,
  auditVerify: null,
  findings: [],
  scan: null,
  providers: [],
  apis: [],
  usage: null,
  policy: null,
  isolation: null,
  rls: null,
  spec: null,
  specChecks: null,
  analyze: null,
  providerTests: {},
  apiTests: {},
  bundleVerify: null,
  notice: null,
  busy: null,
};

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(initialState);
  const started = useRef(false);

  const patch = useCallback((next: Partial<WorkspaceState>) => {
    setState((prev) => ({ ...prev, ...next }));
  }, []);

  const fail = useCallback(
    (error: unknown) => {
      patch({ notice: { kind: 'err', text: errorMessage(error) }, busy: null });
    },
    [patch],
  );

  const loadRun = useCallback(
    async (token: string, runId: string) => {
      const { run, nodes, log } = await (async () => {
        const [runValue, nodeValues, logValue] = await Promise.all([
          api.run(token, runId),
          api.nodes(token, runId),
          api.log(token, runId, 0),
        ]);
        return { run: runValue, nodes: nodeValues, log: logValue };
      })();
      patch({
        activeRunId: run.id,
        activeRun: run,
        nodes,
        logs: log.lines,
      });
      if (TERMINAL.has(run.status) || run.proof_score !== null) {
        try {
          const proof = await api.proof(token, run.id);
          patch({ proof });
        } catch {
          // Proof is optional while a run is still moving.
        }
      }
      return run;
    },
    [patch],
  );

  const loadProvidersFor = useCallback(
    async (token: string) => {
      patch({ providers: await api.providers(token) });
    },
    [patch],
  );

  const loadApisFor = useCallback(
    async (token: string) => {
      patch({ apis: await api.apis(token) });
    },
    [patch],
  );

  const loadUsageFor = useCallback(
    async (token: string) => {
      patch({ usage: await api.usage(token) });
    },
    [patch],
  );

  const loadPolicyFor = useCallback(
    async (token: string) => {
      patch({ policy: await api.policy(token) });
    },
    [patch],
  );

  const loadWorkspace = useCallback(
    async (token: string, meta: MetaConfig) => {
      patch({ tenant: await api.tenant(token) });

      if (!meta.features.database) {
        await loadPolicyFor(token);
        return;
      }

      const projects = await api.projects(token);
      const firstId = projects[0]?.id ?? null;
      patch({ projects, activeProjectId: firstId });

      if (firstId) {
        const [spec, runs] = await Promise.all([
          api.spec(token, firstId),
          api.runs(token, firstId),
        ]);
        patch({ spec, runs });
        if (runs[0]) {
          await loadRun(token, runs[0].id);
        }
      }

      await Promise.allSettled([
        loadProvidersFor(token),
        loadApisFor(token),
        loadUsageFor(token),
        loadPolicyFor(token),
      ]);
    },
    [
      loadApisFor,
      loadPolicyFor,
      loadProvidersFor,
      loadRun,
      loadUsageFor,
      patch,
    ],
  );

  const bootstrap = useCallback(async () => {
    patch({ status: 'loading', error: null, mode: 'loading' });
    try {
      const [meta, health] = await Promise.all([api.meta(), api.health()]);
      patch({ meta, health });

      // If a real auth token was stored (Supabase login), prefer it.
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem('reporx.token') : null;
      if (stored) {
        try {
          const user = await api.me(stored);
          patch({ token: stored, user });
          await loadWorkspace(stored, meta);
          patch({ status: 'ready', mode: meta.features.database ? 'db' : 'preview' });
          return;
        } catch {
          // fall through to demo/auth mode
          if (typeof window !== 'undefined') window.localStorage.removeItem('reporx.token');
        }
      }

      if (!meta.demo_mode) {
        patch({ status: 'ready', mode: 'auth' });
        return;
      }

      const demo = await api.demoToken(getClientId());
      let user = demo.user;
      try {
        user = await api.me(demo.access_token);
      } catch {
        // The minted token is still usable; keep the signed identity.
      }
      patch({ token: demo.access_token, user });
      await loadWorkspace(demo.access_token, meta);
      patch({
        status: 'ready',
        mode: meta.features.database ? 'db' : 'preview',
      });
    } catch (error) {
      patch({
        status: 'error',
        error: errorMessage(error),
        mode: 'offline',
      });
    }
  }, [loadWorkspace, patch]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!state.notice) return;
    const timer = window.setTimeout(() => {
      patch({ notice: null });
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [patch, state.notice]);

  const dismissNotice = useCallback(() => patch({ notice: null }), [patch]);

  const refreshAll = useCallback(async () => {
    const token = state.token;
    const meta = state.meta;
    if (!token || !meta) return;
    patch({ busy: 'refresh' });
    try {
      const [health, metaValue] = await Promise.all([api.health(), api.meta()]);
      patch({ health, meta: metaValue });
      if (metaValue.features.database) {
        patch({ projects: await api.projects(token) });
        if (state.activeProjectId) {
          const [spec, runs] = await Promise.all([
            api.spec(token, state.activeProjectId),
            api.runs(token, state.activeProjectId),
          ]);
          patch({ spec, runs });
        }
        await Promise.allSettled([
          loadProvidersFor(token),
          loadApisFor(token),
          loadUsageFor(token),
          loadPolicyFor(token),
        ]);
      } else {
        await loadPolicyFor(token);
      }
      patch({ busy: null, notice: { kind: 'ok', text: 'State refreshed.' } });
    } catch (error) {
      fail(error);
    }
  }, [
    fail,
    loadApisFor,
    loadPolicyFor,
    loadProvidersFor,
    loadUsageFor,
    patch,
    state.activeProjectId,
    state.meta,
    state.token,
  ]);

  const signInWithToken = useCallback(
    async (raw: string) => {
      const token = raw.trim();
      if (!token) return;
      patch({ busy: 'auth' });
      try {
        const meta = state.meta ?? (await api.meta());
        const user = await api.me(token);
        patch({ token, user, meta });
        await loadWorkspace(token, meta);
        patch({
          status: 'ready',
          mode: meta.features.database ? 'db' : 'preview',
          busy: null,
          notice: { kind: 'ok', text: `Signed in as ${user.email}.` },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadWorkspace, patch, state.meta],
  );

  const signOut = useCallback(() => {
    patch({
      ...initialState,
      status: 'ready',
      mode: 'auth',
      meta: state.meta,
      health: state.health,
    });
  }, [patch, state.health, state.meta]);

  const resetDemo = useCallback(() => {
    try {
      window.localStorage.removeItem(CLIENT_KEY);
    } catch {
      // Storage can be blocked; a reload still re-mints from the fallback id.
    }
    window.location.reload();
  }, []);

  const createProject = useCallback(
    async (name: string, template?: string | null) => {
      const token = state.token;
      if (!token) return null;
      patch({ busy: 'project' });
      try {
        const project = await api.createProject(token, name, template);
        patch({
          projects: [project, ...state.projects],
          activeProjectId: project.id,
          activeProject: project,
          spec: null,
          specChecks: null,
          runs: [],
          activeRun: null,
          activeRunId: null,
          nodes: [],
          logs: [],
          proof: null,
          audit: null,
          findings: [],
          busy: null,
          notice: { kind: 'ok', text: `Project "${project.name}" created.` },
        });
        return project;
      } catch (error) {
        fail(error);
        return null;
      }
    },
    [fail, patch, state.projects, state.token],
  );

  const removeProject = useCallback(
    async (projectId: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `delete:${projectId}` });
      try {
        await api.deleteProject(token, projectId);
        const projects = state.projects.filter((item) => item.id !== projectId);
        const wasActive = state.activeProjectId === projectId;
        patch({
          projects,
          activeProjectId: wasActive ? (projects[0]?.id ?? null) : state.activeProjectId,
          spec: wasActive ? null : state.spec,
          runs: wasActive ? [] : state.runs,
          activeRun: wasActive ? null : state.activeRun,
          activeRunId: wasActive ? null : state.activeRunId,
          busy: null,
          notice: { kind: 'ok', text: 'Project deleted.' },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.activeProjectId, state.projects, state.runs, state.spec, state.token],
  );

  const selectProject = useCallback(
    async (projectId: string) => {
      const token = state.token;
      patch({
        activeProjectId: projectId,
        spec: null,
        specChecks: null,
        runs: [],
        activeRun: null,
        activeRunId: null,
        nodes: [],
        logs: [],
        proof: null,
        audit: null,
        auditVerify: null,
        findings: [],
        scan: null,
        bundleVerify: null,
      });
      if (!token || !state.meta?.features.database) return;
      patch({ busy: `project:${projectId}` });
      try {
        const [spec, runs] = await Promise.all([
          api.spec(token, projectId),
          api.runs(token, projectId),
        ]);
        patch({ spec, runs, busy: null });
        if (runs[0]) await loadRun(token, runs[0].id);
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadRun, patch, state.meta, state.token],
  );

  const generateSpec = useCallback(
    async (brief: string, template?: string | null) => {
      const token = state.token;
      if (!token) return;
      if (!brief.trim()) {
        patch({ notice: { kind: 'err', text: 'Write a brief first.' } });
        return;
      }
      patch({ busy: 'spec' });
      try {
        if (!state.meta?.features.database) {
          const analyze = await api.analyze(brief);
          patch({
            analyze,
            spec: null,
            specChecks: null,
            busy: null,
            notice: {
              kind: 'info',
              text:
                analyze.mode === 'live'
                  ? 'Spec generated with a live model. The run engine still needs Postgres.'
                  : 'Spec generated by the deterministic zero-key analyzer.',
            },
          });
          return;
        }

        let projectId = state.activeProjectId;
        let projects = state.projects;
        if (!projectId) {
          const project = await api.createProject(token, projectName(brief), template);
          projectId = project.id;
          projects = [project, ...projects];
          patch({ projects, activeProjectId: project.id });
        }

        const spec = await api.generateSpec(token, {
          brief,
          project_id: projectId,
          template: template ?? null,
        });
        let specChecks: ChecksOut | null = null;
        try {
          specChecks = await api.checks(token, projectId);
        } catch {
          // Readiness is also present on the spec; checks are a bonus.
        }
        patch({
          spec,
          specChecks,
          analyze: null,
          busy: null,
          notice: {
            kind: 'ok',
            text: spec.simulated
              ? 'Spec generated deterministically. Its readiness score is real.'
              : 'Spec generated with a live model.',
          },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.activeProjectId, state.meta, state.projects, state.token],
  );

  const startRun = useCallback(
    async (brief: string, template?: string | null) => {
      const token = state.token;
      if (!token) return;
      if (!state.meta?.features.database) {
        patch({
          notice: {
            kind: 'info',
            text: 'The run engine needs Postgres. Set DATABASE_URL to unlock it; preview stays keyless.',
          },
        });
        return;
      }
      if (!state.activeProjectId) {
        patch({ notice: { kind: 'err', text: 'Generate a spec first so a project exists.' } });
        return;
      }
      if (!brief.trim()) {
        patch({ notice: { kind: 'err', text: 'Write a brief first.' } });
        return;
      }
      patch({ busy: 'run', proof: null, audit: null, findings: [], scan: null });
      try {
        const { run_id } = await api.createRun(token, {
          project_id: state.activeProjectId,
          brief,
          template: template ?? null,
          mode: 'demo',
        });
        await loadRun(token, run_id);
        const runs = await api.runs(token, state.activeProjectId);
        patch({ runs, busy: null, notice: { kind: 'ok', text: 'Build started.' } });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadRun, patch, state.activeProjectId, state.meta, state.token],
  );

  const refreshRun = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) return;
    try {
      await loadRun(token, runId);
    } catch (error) {
      fail(error);
    }
  }, [fail, loadRun, state.activeRunId, state.token]);

  const selectRun = useCallback(
    async (runId: string) => {
      const token = state.token;
      if (!token) return;
      patch({
        busy: `run:${runId}`,
        proof: null,
        audit: null,
        auditVerify: null,
        findings: [],
        scan: null,
        bundleVerify: null,
      });
      try {
        await loadRun(token, runId);
        patch({ busy: null });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadRun, patch, state.token],
  );

  const runAction = useCallback(
    async (action: RunAction) => {
      const token = state.token;
      const runId = state.activeRunId;
      if (!token || !runId) return;
      patch({ busy: `action:${action}` });
      try {
        await api.action(token, runId, action);
        await loadRun(token, runId);
        patch({ busy: null, notice: { kind: 'ok', text: `Action ${action} accepted.` } });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadRun, patch, state.activeRunId, state.token],
  );

  const loadAudit = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) {
      patch({ notice: { kind: 'err', text: 'Select a run first.' } });
      return;
    }
    patch({ busy: 'audit' });
    try {
      const [audit, findings] = await Promise.all([
        api.audit(token, runId),
        api.findings(token, runId).catch(() => []),
      ]);
      patch({
        audit,
        findings,
        auditVerify: null,
        busy: null,
      });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.activeRunId, state.token]);

  const verifyAudit = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) return;
    patch({ busy: 'audit-verify' });
    try {
      const auditVerify = await api.verifyAudit(token, runId);
      patch({
        auditVerify,
        busy: null,
        notice: {
          kind: auditVerify.chain_ok ? 'ok' : 'err',
          text: auditVerify.chain_ok
            ? `Chain valid across ${auditVerify.event_count} events.`
            : `Chain broken at seq ${auditVerify.broken_at ?? '?'}.`,
        },
      });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.activeRunId, state.token]);

  const tamperAudit = useCallback(
    async (restore: boolean) => {
      const token = state.token;
      const runId = state.activeRunId;
      if (!token || !runId) return;
      patch({ busy: restore ? 'audit-restore' : 'audit-tamper' });
      try {
        const result: TamperOut = await api.tamperAudit(token, runId, restore);
        const audit = await api.audit(token, runId).catch(() => null);
        patch({
          audit: audit ?? state.audit,
          auditVerify: null,
          busy: null,
          notice: {
            kind: restore ? 'ok' : 'info',
            text: restore
              ? 'Tampered row restored. Chain should verify again.'
              : `Tampered seq ${result.seq ?? '?'}. Verify now to see the break.`,
          },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.activeRunId, state.audit, state.token],
  );

  const loadFindings = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) return;
    try {
      patch({ findings: await api.findings(token, runId) });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.activeRunId, state.token]);

  const updateFindingStatus = useCallback(async (id: string, status: string, reason?: string) => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) return;
    try {
      await api.updateFindingStatus(token, id, { status, reason });
      patch({ findings: await api.findings(token, runId), notice: { kind: 'ok', text: `Finding marked ${status}.` } });
    } catch (error) { fail(error); }
  }, [fail, patch, state.activeRunId, state.token]);

  const guidedFix = useCallback(async (id: string) => {
    const token = state.token;
    if (!token) return null;
    try {
      const plan = await api.guidedFix(token, id);
      patch({ notice: { kind: 'info', text: plan.message || 'Guided fix plan generated (no code changed).' } });
      return plan;
    } catch (error) { fail(error); return null; }
  }, [fail, patch, state.token]);

  const runScan = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) {
      patch({ notice: { kind: 'err', text: 'Select a run first.' } });
      return;
    }
    patch({ busy: 'scan' });
    try {
      const scan = await api.scan(token, runId);
      const findings = await api.findings(token, runId).catch(() => state.findings);
      patch({
        scan,
        findings,
        busy: null,
        notice: {
          kind: scan.blocked ? 'err' : 'ok',
          text: scan.blocked
            ? `Scan blocked: ${scan.critical} critical, ${scan.high} high.`
            : `Scan complete: ${scan.findings} finding(s).`,
        },
      });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.activeRunId, state.findings, state.token]);

  const loadProviders = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    try {
      await loadProvidersFor(token);
    } catch (error) {
      fail(error);
    }
  }, [fail, loadProvidersFor, state.token]);

  const loadApis = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    try {
      await loadApisFor(token);
    } catch (error) {
      fail(error);
    }
  }, [fail, loadApisFor, state.token]);

  const loadUsage = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    try {
      await loadUsageFor(token);
    } catch (error) {
      fail(error);
    }
  }, [fail, loadUsageFor, state.token]);

  const testProvider = useCallback(
    async (name: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `provider:${name}` });
      try {
        const result = await api.testProvider(token, name);
        patch({
          providerTests: { ...state.providerTests, [name]: result },
          busy: null,
          notice: { kind: result.ok ? 'ok' : 'info', text: result.note },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.providerTests, state.token],
  );

  const saveProviderKey = useCallback(
    async (name: string, key: string) => {
      const token = state.token;
      if (!token) return;
      if (key.trim().length < 8) {
        patch({ notice: { kind: 'err', text: 'Key must be at least 8 characters.' } });
        return;
      }
      patch({ busy: `key:${name}` });
      try {
        const result: ProviderKeyResult = await api.saveProviderKey(token, name, key.trim());
        await loadProvidersFor(token);
        patch({
          busy: null,
          notice: {
            kind: 'ok',
            text: `${result.provider} key stored (…${result.key_last4 ?? '****'}). It is never returned.`,
          },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadProvidersFor, patch, state.token],
  );

  const deleteProviderKey = useCallback(
    async (name: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `key:${name}` });
      try {
        await api.deleteProviderKey(token, name);
        await loadProvidersFor(token);
        patch({
          busy: null,
          notice: { kind: 'ok', text: `${name} key revoked.` },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadProvidersFor, patch, state.token],
  );

  const testApi = useCallback(
    async (name: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `api:${name}` });
      try {
        const result = await api.testApi(token, name);
        patch({
          apiTests: { ...state.apiTests, [name]: result },
          busy: null,
          notice: { kind: result.ok ? 'ok' : 'info', text: result.note },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.apiTests, state.token],
  );

  const killApi = useCallback(
    async (name: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `api:${name}` });
      try {
        await api.killApi(token, name);
        await loadApisFor(token);
        patch({ busy: null, notice: { kind: 'info', text: `${name} killed. Fallback takes over.` } });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadApisFor, patch, state.token],
  );

  const restoreApi = useCallback(
    async (name: string) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: `api:${name}` });
      try {
        await api.restoreApi(token, name);
        await loadApisFor(token);
        patch({ busy: null, notice: { kind: 'ok', text: `${name} restored.` } });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadApisFor, patch, state.token],
  );

  const loadPolicy = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    try {
      await loadPolicyFor(token);
    } catch (error) {
      fail(error);
    }
  }, [fail, loadPolicyFor, state.token]);

  const runIsolation = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    patch({ busy: 'isolation' });
    try {
      const isolation = await api.isolationCheck(token);
      patch({ isolation, busy: null });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.token]);

  const runRls = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    patch({ busy: 'rls' });
    try {
      const rls = await api.rlsTest(token);
      patch({ rls, busy: null });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.token]);

  const downloadBundle = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) return;
    patch({ busy: 'bundle' });
    try {
      const { blob, sha } = await api.bundle(token, runId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `reporx-${runId.slice(0, 8)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      patch({
        busy: null,
        notice: {
          kind: 'ok',
          text: sha ? `Bundle downloaded. SHA-256 ${sha.slice(0, 16)}…` : 'Bundle downloaded.',
        },
      });
    } catch (error) {
      fail(error);
    }
  }, [fail, patch, state.activeRunId, state.token]);

  const verifyBundle = useCallback(
    async (file: File) => {
      const token = state.token;
      if (!token) return;
      patch({ busy: 'bundle-verify' });
      try {
        const bundleVerify = await api.verifyBundle(token, file);
        patch({
          bundleVerify,
          busy: null,
          notice: {
            kind: bundleVerify.valid ? 'ok' : 'err',
            text: bundleVerify.valid
              ? 'Bundle verified: signature, chain and files match.'
              : `Bundle rejected: ${bundleVerify.reason ?? 'verification failed'}.`,
          },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.token],
  );

  const activeProject = useMemo(
    () => state.projects.find((project) => project.id === state.activeProjectId) ?? null,
    [state.activeProjectId, state.projects],
  );

  const mode: WorkspaceMode = state.status === 'loading'
    ? 'loading'
    : state.status === 'error'
      ? 'offline'
      : state.token
        ? state.meta?.features.database
          ? 'db'
          : 'preview'
        : 'auth';

  const value: Workspace = {
    ...state,
    mode,
    activeProject,
    bootstrap,
    signInWithToken,
    signOut,
    resetDemo,
    dismissNotice,
    refreshAll,
    createProject,
    removeProject,
    selectProject,
    generateSpec,
    startRun,
    refreshRun,
    selectRun,
    runAction,
    loadAudit,
    verifyAudit,
    tamperAudit,
    loadFindings,
    updateFindingStatus,
    guidedFix,
    runScan,
    loadProviders,
    loadApis,
    loadUsage,
    testProvider,
    saveProviderKey,
    deleteProviderKey,
    testApi,
    killApi,
    restoreApi,
    loadPolicy,
    runIsolation,
    runRls,
    downloadBundle,
    verifyBundle,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): Workspace {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return value;
}
