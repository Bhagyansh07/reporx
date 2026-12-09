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
import { ApiError, api, errorMessage, resolveSupabaseAuth, type RunAction } from './api';
import type {
  AIReviewResponse,
  AnalysisStageState,
  AnalyzeResult,
  ApiSlot,
  ApiTest,
  AuditOut,
  AuditVerify,
  BundleVerify,
  ChecksOut,
  Finding,
  Health,
  ImportFileResponse,
  ImportRecord,
  ImportTreeEntry,
  IsolationCheck,
  LogLine,
  MetaConfig,
  Project,
  ProjectIntelligence,
  ProofReport,
  Provider,
  ProviderKeyResult,
  ProviderTest,
  RlsResult,
  Run,
  RunNode,
  SbomReport,
  ScanResult,
  SecurityPolicy,
  SessionUser,
  SpecBundle,
  TamperOut,
  Tenant,
  UsageSummary,
} from './types';

const CLIENT_KEY = 'reporx.client_id';
const TOKEN_KEY = 'reporx.token';
const REFRESH_TOKEN_KEY = 'reporx.refresh_token';
const ACTIVE_PROJECT_KEY = 'reporx.active_project_id';

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage may be blocked; continue without persistence.
  }
}

export type WorkspaceMode = 'loading' | 'offline' | 'auth' | 'preview' | 'db';
export type BusyKey = string | null;
export type Notice = { kind: 'ok' | 'err' | 'info'; text: string } | null;

export interface AnalysisWorkflowState {
  active: boolean;
  sourceLabel: string;
  kind: 'github' | 'zip';
  completed: boolean;
  quarantined: boolean;
  error: string | null;
  warnings: string[];
  stages: AnalysisStageState[];
  languages: string[];
  frameworks: string[];
  fileCount: number;
}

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
  imports: ImportRecord[];
  activeImportId: string | null;
  importTree: ImportTreeEntry[];
  intelligence: ProjectIntelligence | null;
  sbom: SbomReport | null;
  analysisState: AnalysisWorkflowState | null;
  selectedNodeId: string | null;
  selectedFindingId: string | null;
  selectedFilePath: string | null;
  selectedFileLine: number | null;
  selectedFileImportId: string | null;
  aiInsightsResult: { projectId: string; question: string; response: AIReviewResponse } | null;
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
  loadIntelligence: (projectIdOverride?: string) => Promise<ProjectIntelligence | null>;
  importGithubRepo: (url: string, ref?: string) => Promise<boolean>;
  uploadZipArchive: (file: File) => Promise<boolean>;
  dismissAnalysis: () => void;
  setSelectedNodeId: (nodeId: string | null) => void;
  setSelectedFindingId: (findingId: string | null) => void;
  openCodeFile: (path: string, line?: number | null, importId?: string | null) => void;
  readFileContent: (path: string, importId?: string | null) => Promise<ImportFileResponse>;
  askAiInsights: (question: string, providerMode?: string) => Promise<AIReviewResponse>;
  loadSbom: () => Promise<SbomReport | null>;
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
  runSecurityInspection: () => Promise<void>;
  updateFindingStatus: (id: string, status: string, reason?: string) => Promise<void>;
  guidedFix: (
    id: string,
    opts?: { apply?: boolean; run_tests?: string },
  ) => Promise<Record<string, unknown> | null>;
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
  if (!clean) return 'Untitled project';
  return clean.length > 52 ? `${clean.slice(0, 49).trimEnd()}...` : clean;
}

function deriveRepoName(url: string): string {
  try {
    const clean = url.trim().replace(/\.git$/, '').replace(/\/+$/, '');
    const parts = clean.split('/');
    return parts.slice(-2).join('/') || 'GitHub Repository';
  } catch {
    return 'GitHub Repository';
  }
}

function buildInitialStages(kind: 'github' | 'zip'): AnalysisStageState[] {
  return [
    {
      key: 'reading',
      label: kind === 'github' ? 'Cloning & fetching repository' : 'Extracting ZIP archive',
      detail: 'Validating files, size bounds, and archive structure',
      status: 'active',
    },
    {
      key: 'scanning',
      label: 'Scanning secrets & taint patterns',
      detail: 'Checking for exposed credentials and unsafe sinks',
      status: 'pending',
    },
    {
      key: 'languages',
      label: 'Detecting languages & frameworks',
      detail: 'Inspecting package manifests, extensions, and config files',
      status: 'pending',
    },
    {
      key: 'entrypoints',
      label: 'Identifying entrypoints & routes',
      detail: 'Locating app roots, Next.js handlers, and FastAPI/Express endpoints',
      status: 'pending',
    },
    {
      key: 'symbols',
      label: 'Parsing symbols, imports & calls',
      detail: 'Running Python AST and JS/TS module import resolution',
      status: 'pending',
    },
    {
      key: 'routes_models',
      label: 'Discovering data models & services',
      detail: 'Mapping ORM classes, schemas, and service modules',
      status: 'pending',
    },
    {
      key: 'graph',
      label: 'Generating architecture map',
      detail: 'Assembling typed nodes, relationships, and evidence badges',
      status: 'pending',
    },
  ];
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
  imports: [],
  activeImportId: null,
  importTree: [],
  intelligence: null,
  sbom: null,
  analysisState: null,
  selectedNodeId: null,
  selectedFindingId: null,
  selectedFilePath: null,
  selectedFileLine: null,
  selectedFileImportId: null,
  aiInsightsResult: null,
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
      if (error instanceof ApiError && error.status === 401) {
        writeStorage(TOKEN_KEY, null);
        writeStorage(REFRESH_TOKEN_KEY, null);
        writeStorage(ACTIVE_PROJECT_KEY, null);
        setState((prev) => ({
          ...initialState,
          status: 'ready',
          mode: 'auth',
          meta: prev.meta,
          health: prev.health,
          error: 'Your session expired or was rejected (401). Please sign in again.',
        }));
        return;
      }
      patch({ notice: { kind: 'err', text: errorMessage(error) }, busy: null });
    },
    [patch],
  );

  const loadRun = useCallback(
    async (token: string, runId: string) => {
      const [runValue, nodeValues, logValue, findingsValue] = await Promise.all([
        api.run(token, runId),
        api.nodes(token, runId),
        api.log(token, runId, 0),
        api.findings(token, runId).catch(() => [] as Finding[]),
      ]);
      patch({
        activeRunId: runValue.id,
        activeRun: runValue,
        nodes: nodeValues,
        logs: logValue.lines,
        findings: findingsValue,
      });
      if (TERMINAL.has(runValue.status) || runValue.proof_score !== null) {
        try {
          const proof = await api.proof(token, runValue.id);
          patch({ proof });
        } catch {
          // Proof report is optional until run reaches terminal state.
        }
      }
      return runValue;
    },
    [patch],
  );

  const loadProjectIntelligenceBundle = useCallback(
    async (token: string, projectId: string): Promise<ProjectIntelligence | null> => {
      const [intel, importList] = await Promise.all([
        api.getProjectIntelligence(token, projectId),
        api.imports(token, projectId).catch(() => [] as ImportRecord[]),
      ]);
      const activeImportId = intel.import_id ?? importList[0]?.id ?? null;
      patch({
        intelligence: intel,
        imports: importList,
        activeImportId,
        importTree: [],
      });
      if (activeImportId) {
        void api
          .getImportTree(token, activeImportId)
          .then((treeRes) => {
            setState((prev) =>
              prev.activeImportId === activeImportId
                ? { ...prev, importTree: treeRes.tree ?? [] }
                : prev,
            );
          })
          .catch(() => {});
      }
      return intel;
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
      if (!meta.features.database) {
        const [tenant] = await Promise.all([api.tenant(token), loadPolicyFor(token).catch(() => null)]);
        patch({ tenant });
        return;
      }

      const [tenant, projects] = await Promise.all([api.tenant(token), api.projects(token)]);
      const storedProjectId = readStorage(ACTIVE_PROJECT_KEY);
      let chosenId: string | null = null;
      setState((prev) => {
        const preferred =
          (prev.activeProjectId && projects.some((p) => p.id === prev.activeProjectId)
            ? prev.activeProjectId
            : null) ??
          (storedProjectId && projects.some((p) => p.id === storedProjectId)
            ? storedProjectId
            : projects[0]?.id ?? null);
        chosenId = preferred;
        const activeProject = projects.find((p) => p.id === preferred) ?? null;
        const switchedAway = prev.activeProjectId && prev.activeProjectId !== preferred;
        return {
          ...prev,
          tenant,
          projects,
          activeProjectId: preferred,
          activeProject,
          ...(switchedAway || !preferred
            ? {
                imports: [],
                activeImportId: null,
                importTree: [],
                intelligence: null,
                selectedNodeId: null,
  selectedFindingId: null,
                selectedFilePath: null,
                selectedFileLine: null,
                selectedFileImportId: null,
              }
            : {}),
        };
      });
      writeStorage(ACTIVE_PROJECT_KEY, chosenId);

      if (chosenId) {
        await loadProjectIntelligenceBundle(token, chosenId).catch(() => null);
        void Promise.allSettled([
          api.spec(token, chosenId).catch(() => null),
          api.runs(token, chosenId).catch(() => [] as Run[]),
        ]).then(async ([specRes, runsRes]) => {
          const spec = specRes.status === 'fulfilled' ? specRes.value : null;
          const runs = runsRes.status === 'fulfilled' ? runsRes.value : [];
          patch({ spec, runs });
          if (runs[0]) {
            await loadRun(token, runs[0].id).catch(() => null);
          }
        });
      }

      // Load secondary telemetry after core project/map data so DB connection pool is never starved.
      void Promise.allSettled([
        loadProvidersFor(token),
        loadApisFor(token),
        loadUsageFor(token),
        loadPolicyFor(token),
      ]);
    },
    [
      loadApisFor,
      loadPolicyFor,
      loadProjectIntelligenceBundle,
      loadProvidersFor,
      loadRun,
      loadUsageFor,
      patch,
    ],
  );

  const bootstrap = useCallback(async () => {
    patch({ status: 'loading', error: null, mode: 'loading' });
    const fetchMetaWithRetry = async (): Promise<MetaConfig> => {
      try {
        return await api.meta();
      } catch (firstError) {
        await new Promise((resolve) => globalThis.setTimeout(resolve, 650));
        try {
          return await api.meta();
        } catch {
          throw firstError;
        }
      }
    };

    try {
      // Do not block initial shell render on /health's DB round-trip; refresh health in background.
      void api.health().then((health) => patch({ health })).catch(() => {});

      let stored = readStorage(TOKEN_KEY);
      const [meta, initialUser] = await Promise.all([
        fetchMetaWithRetry(),
        stored ? api.me(stored).catch(() => null) : Promise.resolve(null),
      ]);
      patch({ meta });

      const finishAuthenticatedBoot = (authToken: string, authUser: SessionUser) => {
        patch({
          token: authToken,
          user: authUser,
          status: 'ready',
          mode: meta.features.database ? 'db' : 'preview',
          busy: 'sync',
        });
        void loadWorkspace(authToken, meta)
          .catch(() => {})
          .finally(() => {
            setState((prev) => (prev.busy === 'sync' ? { ...prev, busy: null } : prev));
          });
      };

      if (stored && initialUser) {
        finishAuthenticatedBoot(stored, initialUser);
        return;
      }

      if (stored) {
        const refresh = readStorage(REFRESH_TOKEN_KEY);
        const supa = resolveSupabaseAuth(meta.auth, meta.demo_mode);
        if (supa.configured && refresh && supa.url && supa.anonKey) {
          try {
            const refreshRes = await fetch(
              `${supa.url}/auth/v1/token?grant_type=refresh_token`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: supa.anonKey },
                body: JSON.stringify({ refresh_token: refresh }),
              },
            );
            if (refreshRes.ok) {
              const refreshed = (await refreshRes.json()) as {
                access_token?: string;
                refresh_token?: string;
              };
              if (refreshed.access_token) {
                stored = refreshed.access_token;
                writeStorage(TOKEN_KEY, refreshed.access_token);
                if (refreshed.refresh_token) {
                  writeStorage(REFRESH_TOKEN_KEY, refreshed.refresh_token);
                }
                const user = await api.me(stored);
                finishAuthenticatedBoot(stored, user);
                return;
              }
            }
          } catch {
            // Refresh failed; fall through to re-auth.
          }
        }
        writeStorage(TOKEN_KEY, null);
        writeStorage(REFRESH_TOKEN_KEY, null);
        writeStorage(ACTIVE_PROJECT_KEY, null);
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
        // Keep token-signed identity if /auth/me falls back.
      }
      writeStorage(TOKEN_KEY, demo.access_token);
      finishAuthenticatedBoot(demo.access_token, user);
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
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [patch, state.notice]);

  const dismissNotice = useCallback(() => patch({ notice: null }), [patch]);

  const setSelectedNodeId = useCallback(
    (nodeId: string | null) => patch({ selectedNodeId: nodeId }),
    [patch],
  );

  const openCodeFile = useCallback(
    (path: string, line?: number | null, importId?: string | null) => {
      patch({
        selectedFilePath: path,
        selectedFileLine: line ?? null,
        selectedFileImportId: importId ?? null,
      });
    },
    [patch],
  );

  const refreshAll = useCallback(async () => {
    const token = state.token;
    const meta = state.meta;
    if (!token || !meta) {
      await bootstrap();
      return;
    }
    patch({ busy: 'refresh' });
    try {
      const [health, metaValue] = await Promise.all([api.health(), api.meta()]);
      patch({ health, meta: metaValue });
      if (metaValue.features.database) {
        patch({ projects: await api.projects(token) });
        if (state.activeProjectId) {
          const [spec, runs] = await Promise.all([
            api.spec(token, state.activeProjectId).catch(() => null),
            api.runs(token, state.activeProjectId).catch(() => [] as Run[]),
          ]);
          patch({ spec, runs });
          await loadProjectIntelligenceBundle(token, state.activeProjectId).catch(() => null);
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
      patch({ busy: null, notice: { kind: 'ok', text: 'Workspace refreshed.' } });
    } catch (error) {
      fail(error);
    }
  }, [
    bootstrap,
    fail,
    loadApisFor,
    loadPolicyFor,
    loadProjectIntelligenceBundle,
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
        writeStorage(TOKEN_KEY, token);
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
    const supa = resolveSupabaseAuth(state.meta?.auth, state.meta?.demo_mode);
    if (supa.configured && supa.url && supa.anonKey && state.token) {
      void fetch(`${supa.url}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${state.token}`,
          apikey: supa.anonKey,
        },
      }).catch(() => {});
    }
    writeStorage(TOKEN_KEY, null);
    writeStorage(REFRESH_TOKEN_KEY, null);
    writeStorage(ACTIVE_PROJECT_KEY, null);
    patch({
      ...initialState,
      status: 'ready',
      mode: 'auth',
      meta: state.meta,
      health: state.health,
    });
  }, [patch, state.health, state.meta, state.token]);

  const resetDemo = useCallback(() => {
    writeStorage(CLIENT_KEY, null);
    writeStorage(TOKEN_KEY, null);
    writeStorage(REFRESH_TOKEN_KEY, null);
    writeStorage(ACTIVE_PROJECT_KEY, null);
    window.location.reload();
  }, []);

  const createProject = useCallback(
    async (name: string, template?: string | null) => {
      const token = state.token;
      if (!token) return null;
      patch({ busy: 'project:create' });
      try {
        const project = await api.createProject(token, name, template);
        writeStorage(ACTIVE_PROJECT_KEY, project.id);
        patch({
          projects: [project, ...state.projects],
          activeProjectId: project.id,
          activeProject: project,
          imports: [],
          activeImportId: null,
          importTree: [],
          intelligence: null,
          sbom: null,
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
        const nextActive = wasActive ? (projects[0]?.id ?? null) : state.activeProjectId;
        if (wasActive) writeStorage(ACTIVE_PROJECT_KEY, nextActive);
        patch({
          projects,
          activeProjectId: nextActive,
          activeProject: wasActive ? (projects[0] ?? null) : state.activeProject,
          analysisState: wasActive ? null : state.analysisState,
          intelligence: wasActive ? null : state.intelligence,
          imports: wasActive ? [] : state.imports,
          importTree: wasActive ? [] : state.importTree,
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
    [
      fail,
      patch,
      state.activeProject,
      state.activeProjectId,
      state.analysisState,
      state.imports,
      state.importTree,
      state.intelligence,
      state.projects,
      state.runs,
      state.spec,
      state.token,
    ],
  );

  const selectProject = useCallback(
    async (projectId: string) => {
      const token = state.token;
      writeStorage(ACTIVE_PROJECT_KEY, projectId);
      patch({
        activeProjectId: projectId,
        imports: [],
        activeImportId: null,
        importTree: [],
        intelligence: null,
        sbom: null,
        selectedNodeId: null,
  selectedFindingId: null,
        selectedFilePath: null,
        selectedFileLine: null,
        selectedFileImportId: null,
        aiInsightsResult: null,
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
          api.spec(token, projectId).catch(() => null),
          api.runs(token, projectId).catch(() => [] as Run[]),
        ]);
        patch({ spec, runs });
        if (runs[0]) await loadRun(token, runs[0].id).catch(() => null);
        await loadProjectIntelligenceBundle(token, projectId).catch(() => null);
        patch({ busy: null });
      } catch (error) {
        fail(error);
      }
    },
    [fail, loadProjectIntelligenceBundle, loadRun, patch, state.meta, state.token],
  );

  const loadIntelligence = useCallback(
    async (projectIdOverride?: string): Promise<ProjectIntelligence | null> => {
      const token = state.token;
      const targetId = projectIdOverride ?? state.activeProjectId;
      if (!token || !targetId) return null;
      patch({ busy: 'intelligence' });
      try {
        const intel = await loadProjectIntelligenceBundle(token, targetId);
        patch({ busy: null });
        return intel;
      } catch (error) {
        fail(error);
        return null;
      }
    },
    [fail, loadProjectIntelligenceBundle, patch, state.activeProjectId, state.token],
  );

  const runImportPipeline = useCallback(
    async (
      kind: 'github' | 'zip',
      sourceLabel: string,
      executeImport: (projectId: string) => Promise<ImportRecord>,
    ): Promise<boolean> => {
      const token = state.token;
      if (!token || !state.meta?.features.database) {
        patch({
          notice: {
            kind: 'err',
            text: 'Backend database is required to persist and analyze repository imports. Start FastAPI with DATABASE_URL configured.',
          },
        });
        return false;
      }

      const stages = buildInitialStages(kind);
      const setStages = (
        doneKeys: string[],
        activeKey: string | null,
        extra: Partial<AnalysisWorkflowState> = {},
      ) => {
        patch({
          analysisState: {
            active: true,
            kind,
            sourceLabel,
            completed: false,
            quarantined: false,
            error: null,
            warnings: [],
            languages: [],
            frameworks: [],
            fileCount: 0,
            ...extra,
            stages: stages.map((st) => ({
              ...st,
              status: doneKeys.includes(st.key)
                ? 'done'
                : st.key === activeKey
                  ? 'active'
                  : 'pending',
            })),
          },
        });
      };

      patch({ busy: `import:${kind}` });
      setStages([], 'reading');

      try {
        const createImportProject = async (existingList: Project[]): Promise<Project> => {
          const baseName =
            kind === 'github' ? deriveRepoName(sourceLabel) : sourceLabel.replace(/\.zip$/i, '');
          const created = await api.createProject(token, baseName, 'web-app');
          writeStorage(ACTIVE_PROJECT_KEY, created.id);
          patch({
            projects: [created, ...existingList],
            activeProjectId: created.id,
            activeProject: created,
            imports: [],
            activeImportId: null,
            importTree: [],
            intelligence: null,
            selectedNodeId: null,
  selectedFindingId: null,
          });
          return created;
        };

        let verifiedProjects = state.projects;
        let targetProjectId = state.activeProjectId;

        // If workspace sync is still running or project membership hasn't been confirmed yet,
        // verify against live backend projects so a stale/deleted ID never causes 404.
        if (state.busy === 'sync' || (targetProjectId && !verifiedProjects.some((p) => p.id === targetProjectId))) {
          verifiedProjects = await api.projects(token).catch(() => verifiedProjects);
          if (targetProjectId && !verifiedProjects.some((p) => p.id === targetProjectId)) {
            targetProjectId = null;
            writeStorage(ACTIVE_PROJECT_KEY, null);
          }
        }

        if (!targetProjectId) {
          const project = await createImportProject(verifiedProjects);
          targetProjectId = project.id;
        }

        setStages([], 'reading');
        let imported: ImportRecord;
        try {
          imported = await executeImport(targetProjectId);
        } catch (importErr) {
          if (importErr instanceof ApiError && importErr.status === 404) {
            // Active project was deleted or belongs to a prior account; refresh and create a clean project.
            const liveProjects = await api.projects(token).catch(() => []);
            const fallbackProject = await createImportProject(
              liveProjects.filter((p) => p.id !== targetProjectId),
            );
            targetProjectId = fallbackProject.id;
            imported = await executeImport(targetProjectId);
          } else {
            throw importErr;
          }
        }

        const warnings: string[] = [];
        if (imported.status === 'quarantined') {
          warnings.push('Import was quarantined by safety rules; analysis may be partial.');
        }
        if (imported.secret_findings > 0) {
          warnings.push(`${imported.secret_findings} potential secret(s) detected and redacted during import.`);
        }
        if (imported.taint_findings > 0) {
          warnings.push(`${imported.taint_findings} taint pattern(s) flagged during import scan.`);
        }

        setStages(['reading', 'scanning'], 'languages', {
          fileCount: imported.file_count,
          languages: imported.languages,
          warnings,
        });

        const intel = await loadProjectIntelligenceBundle(token, targetProjectId);

        patch({
          busy: null,
          analysisState: {
            active: true,
            kind,
            sourceLabel,
            completed: true,
            quarantined: imported.status === 'quarantined',
            error: null,
            warnings: [...warnings, ...(intel?.limitations?.slice(0, 2) ?? [])],
            languages: intel?.languages ?? imported.languages,
            frameworks: (intel?.frameworks ?? []).map((f) => f.name),
            fileCount: intel?.files ?? imported.file_count,
            stages: stages.map((st) => ({ ...st, status: 'done' })),
          },
          notice: {
            kind: imported.status === 'quarantined' ? 'info' : 'ok',
            text: `Indexed ${intel?.files ?? imported.file_count} files and ${(intel?.graph?.nodes ?? []).length} architecture nodes.${imported.status === 'quarantined' ? ' Safety scan quarantined the import; review redacted findings before trusting outputs.' : ''}`,
          },
        });
        return true;
      } catch (error) {
        const msg = errorMessage(error);
        patch({
          busy: null,
          analysisState: {
            active: true,
            kind,
            sourceLabel,
            completed: false,
            quarantined: false,
            error: msg,
            warnings: [],
            languages: [],
            frameworks: [],
            fileCount: 0,
            stages: stages.map((st) =>
              st.key === 'reading' ? { ...st, status: 'error' } : { ...st, status: 'pending' },
            ),
          },
          notice: { kind: 'err', text: msg },
        });
        return false;
      }
    },
    [
      loadProjectIntelligenceBundle,
      patch,
      state.activeProjectId,
      state.meta?.features.database,
      state.projects,
      state.token,
    ],
  );

  const importGithubRepo = useCallback(
    async (url: string, ref?: string) => {
      const token = state.token ?? '';
      return runImportPipeline('github', url.trim(), (projectId) =>
        api.githubImport(token, projectId, url.trim(), ref?.trim() || undefined),
      );
    },
    [runImportPipeline, state.token],
  );

  const uploadZipArchive = useCallback(
    async (file: File) => {
      const token = state.token ?? '';
      return runImportPipeline('zip', file.name, (projectId) =>
        api.uploadImport(token, projectId, file),
      );
    },
    [runImportPipeline, state.token],
  );

  const dismissAnalysis = useCallback(() => patch({ analysisState: null }), [patch]);

  const readFileContent = useCallback(
    async (path: string, importIdOverride?: string | null): Promise<ImportFileResponse> => {
      const targetImportId = importIdOverride ?? state.selectedFileImportId ?? state.activeImportId;
      if (!state.token || !targetImportId) {
        throw new Error('No active imported repository to read source files from.');
      }
      return api.getImportFile(state.token, targetImportId, path);
    },
    [state.activeImportId, state.selectedFileImportId, state.token],
  );

  const askAiInsights = useCallback(
    async (question: string, providerMode = 'auto'): Promise<AIReviewResponse> => {
      if (!state.token || !state.activeProjectId) {
        throw new Error('Select or import a project before running AI insights.');
      }
      const res = await api.aiReview(state.token, state.activeProjectId, {
        question,
        provider_mode: providerMode,
      });
      patch({
        aiInsightsResult: {
          projectId: state.activeProjectId,
          question,
          response: res,
        },
      });
      return res;
    },
    [patch, state.activeProjectId, state.token],
  );

  const loadSbom = useCallback(async (): Promise<SbomReport | null> => {
    if (!state.token || !state.activeProjectId) return null;
    try {
      const sbom = await api.getProjectSbom(state.token, state.activeProjectId);
      patch({ sbom });
      return sbom;
    } catch (error) {
      fail(error);
      return null;
    }
  }, [fail, patch, state.activeProjectId, state.token]);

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
                  ? 'Spec generated with a live model.'
                  : 'Spec generated by deterministic zero-key analyzer.',
            },
          });
          return;
        }

        let projectId = state.activeProjectId;
        let projects = state.projects;
        if (!projectId && (state.busy === 'sync' || projects.length === 0)) {
          const liveProjects = await api.projects(token).catch(() => projects);
          projects = liveProjects;
          const storedId = readStorage(ACTIVE_PROJECT_KEY);
          const matched =
            (storedId && liveProjects.find((p) => p.id === storedId)) ?? liveProjects[0] ?? null;
          if (matched) {
            projectId = matched.id;
            writeStorage(ACTIVE_PROJECT_KEY, matched.id);
            patch({ projects: liveProjects, activeProjectId: matched.id, activeProject: matched });
          }
        }
        if (!projectId) {
          const project = await api.createProject(token, projectName(brief), template);
          projectId = project.id;
          projects = [project, ...projects];
          writeStorage(ACTIVE_PROJECT_KEY, project.id);
          patch({ projects, activeProjectId: project.id, activeProject: project });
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
          // Checks summary is optional when readiness already exists on spec.
        }
        patch({
          spec,
          specChecks,
          analyze: null,
          busy: null,
          notice: {
            kind: 'ok',
            text: spec.simulated
              ? 'Spec generated deterministically.'
              : 'Spec generated with a live model.',
          },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.activeProjectId, state.busy, state.meta, state.projects, state.token],
  );

  const startRun = useCallback(
    async (brief: string, template?: string | null) => {
      const token = state.token;
      if (!token) return;
      if (!state.meta?.features.database) {
        patch({
          notice: {
            kind: 'info',
            text: 'The run engine needs Postgres. Configure DATABASE_URL to execute runs.',
          },
        });
        return;
      }
      if (!state.activeProjectId) {
        patch({ notice: { kind: 'err', text: 'Create or select a real project first.' } });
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
        patch({ runs, busy: null, notice: { kind: 'ok', text: 'Run started.' } });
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

  const updateFindingStatus = useCallback(
    async (id: string, status: string, reason?: string) => {
      const token = state.token;
      const runId = state.activeRunId;
      if (!token || !runId) return;
      try {
        await api.updateFindingStatus(token, id, { status, reason });
        patch({
          findings: await api.findings(token, runId),
          notice: { kind: 'ok', text: `Finding marked ${status}.` },
        });
      } catch (error) {
        fail(error);
      }
    },
    [fail, patch, state.activeRunId, state.token],
  );

  const guidedFix = useCallback(
    async (id: string, opts?: { apply?: boolean; run_tests?: string }) => {
      const token = state.token;
      if (!token) return null;
      try {
        const plan = (await api.guidedFix(token, id, opts)) as Record<string, unknown>;
        patch({
          notice: {
            kind: 'info',
            text: String(plan.message || 'Guided fix plan generated.'),
          },
        });
        return plan;
      } catch (error) {
        fail(error);
        return null;
      }
    },
    [fail, patch, state.token],
  );

  const runScan = useCallback(async () => {
    const token = state.token;
    const runId = state.activeRunId;
    if (!token || !runId) {
      patch({ notice: { kind: 'err', text: 'Select or run a build first.' } });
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

  const setSelectedFindingId = useCallback(
    (selectedFindingId: string | null) => {
      patch({ selectedFindingId });
    },
    [patch],
  );

  const runSecurityInspection = useCallback(async () => {
    const token = state.token;
    if (!token) return;
    if (!state.activeProjectId) {
      patch({ notice: { kind: 'err', text: 'Import or select a repository first.' } });
      return;
    }
    if (!state.meta?.features.database) {
      patch({ notice: { kind: 'info', text: 'Security scans require a configured database.' } });
      return;
    }
    patch({ busy: 'scan' });
    try {
      let runId = state.activeRunId;
      const createdRun = !runId;
      if (!runId) {
        const activeProj = state.projects.find((p) => p.id === state.activeProjectId);
        const created = await api.createRun(token, {
          project_id: state.activeProjectId,
          brief: `Security & Quality scan for ${activeProj?.name ?? 'repository'}`,
          template: null,
          mode: 'inspection',
        });
        runId = created.run_id;
      }
      const scan = await api.scan(token, runId);
      const [findings, runs] = await Promise.all([
        api.findings(token, runId).catch(() => state.findings),
        createdRun ? api.runs(token, state.activeProjectId).catch(() => state.runs) : Promise.resolve(state.runs),
      ]);
      if (createdRun) {
        await loadRun(token, runId);
      }
      patch({
        runs,
        scan,
        findings,
        busy: null,
        notice: {
          kind: scan.blocked ? 'err' : 'ok',
          text: scan.blocked
            ? `Scan completed: ${scan.critical} critical, ${scan.high} high findings detected.`
            : `Scan complete: ${scan.findings} finding(s) recorded.`,
        },
      });
    } catch (error) {
      fail(error);
    }
  }, [
    fail,
    loadRun,
    patch,
    state.activeProjectId,
    state.activeRunId,
    state.findings,
    state.meta?.features.database,
    state.projects,
    state.runs,
    state.token,
  ]);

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
            text: `${result.provider} key stored (…${result.key_last4 ?? '****'}).`,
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
        patch({ busy: null, notice: { kind: 'info', text: `${name} killed. Fallback active.` } });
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

  const mode: WorkspaceMode =
    state.status === 'loading'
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
    loadIntelligence,
    importGithubRepo,
    uploadZipArchive,
    dismissAnalysis,
    setSelectedNodeId,
    setSelectedFindingId,
    openCodeFile,
    readFileContent,
    askAiInsights,
    loadSbom,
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
    runSecurityInspection,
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
