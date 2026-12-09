import type {
  AIReviewResponse,
  AnalyzeResult,
  ApiAction,
  ApiSlot,
  ApiTest,
  AuditOut,
  AuditVerify,
  BundleVerify,
  ChecksOut,
  DemoToken,
  Finding,
  Health,
  ImportFileResponse,
  ImportDiff,
  ImportRecord,
  ImportTreeResponse,
  IsolationCheck,
  LogOut,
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
  TraceSpan,
  TraceSummary,
  UsageSummary,
} from './types';

const RAW_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';
export const API_BASE = RAW_BASE.replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly retryAfter: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string | null,
    retryAfter: number | null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }
}

function retryAfterSeconds(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  form?: FormData;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const controller = options.signal ? null : new AbortController();
  const timeoutMs = options.timeoutMs ?? 45000;
  const timer =
    controller && timeoutMs > 0
      ? globalThis.setTimeout(() => controller.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`)), timeoutMs)
      : null;

  try {
    return await fetch(`${API_BASE}/api${path}`, {
      method: options.method ?? (options.body !== undefined || options.form ? 'POST' : 'GET'),
      headers,
      body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
      signal: options.signal ?? controller?.signal,
      cache: 'no-store',
    });
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

async function parseError(response: Response): Promise<ApiError> {
  let code = 'INTERNAL';
  let message = `Request failed (${response.status}).`;
  let requestId: string | null = response.headers.get('x-request-id');
  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string; request_id?: string };
      detail?: unknown;
    };
    if (body.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      requestId = body.error.request_id ?? requestId;
    } else if (typeof body.detail === 'string') {
      message = body.detail;
    } else if (Array.isArray(body.detail)) {
      const first = body.detail[0] as { msg?: string } | undefined;
      code = 'VALIDATION';
      message = first?.msg ?? message;
    }
  } catch {
    // Non-JSON error body (proxy or static host). Keep the status message.
  }
  return new ApiError(
    response.status,
    code,
    message,
    requestId,
    retryAfterSeconds(response.headers.get('retry-after')),
  );
}

async function asJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

export type RunAction = 'pause' | 'resume' | 'cancel' | 'approve' | 'reject' | 'retry';

export const api = {
  base: API_BASE,

  health(): Promise<Health> {
    return request('/health', { timeoutMs: 12000 }).then(asJson<Health>);
  },

  meta(): Promise<MetaConfig> {
    return request('/meta/config', { timeoutMs: 12000 }).then(asJson<MetaConfig>);
  },

  demoToken(clientId: string): Promise<DemoToken> {
    return request('/auth/demo-token', {
      method: 'POST',
      body: { client_id: clientId },
    }).then(asJson<DemoToken>);
  },

  me(token: string): Promise<SessionUser> {
    return request('/auth/me', { token }).then(asJson<SessionUser>);
  },

  tenant(token: string): Promise<Tenant> {
    return request('/tenants/current', { token }).then(asJson<Tenant>);
  },

  projects(token: string): Promise<Project[]> {
    return request('/projects', { token }).then(asJson<Project[]>);
  },

  createProject(token: string, name: string, template?: string | null): Promise<Project> {
    return request('/projects', {
      token,
      method: 'POST',
      body: { name, template: template ?? null },
    }).then(asJson<Project>);
  },

  deleteProject(token: string, projectId: string): Promise<{ deleted: boolean }> {
    return request(`/projects/${projectId}`, { token, method: 'DELETE' }).then(
      asJson<{ deleted: boolean }>,
    );
  },

  spec(token: string, projectId: string): Promise<SpecBundle> {
    return request(`/spec/${projectId}`, { token }).then(asJson<SpecBundle>);
  },

  generateSpec(
    token: string,
    body: {
      brief: string;
      project_id?: string;
      template?: string | null;
      answers?: Record<string, string>;
      constraints?: string | null;
    },
  ): Promise<SpecBundle> {
    return request('/spec/generate', { token, body }).then(asJson<SpecBundle>);
  },

  checks(token: string, projectId: string): Promise<ChecksOut> {
    return request(`/spec/${projectId}/checks`, { token }).then(asJson<ChecksOut>);
  },

  runs(token: string, projectId?: string): Promise<Run[]> {
    const query = projectId
      ? `?project_id=${encodeURIComponent(projectId)}&limit=20`
      : '?limit=20';
    return request(`/runs${query}`, { token }).then(asJson<Run[]>);
  },

  createRun(
    token: string,
    body: { project_id: string; brief: string; template?: string | null; mode?: string },
  ): Promise<{ run_id: string }> {
    return request('/runs', { token, body, timeoutMs: 90000 }).then(
      asJson<{ run_id: string }>,
    );
  },

  run(token: string, runId: string): Promise<Run> {
    return request(`/runs/${runId}`, { token }).then(asJson<Run>);
  },

  nodes(token: string, runId: string): Promise<RunNode[]> {
    return request(`/runs/${runId}/nodes`, { token }).then(asJson<RunNode[]>);
  },

  log(token: string, runId: string, afterSeq = 0): Promise<LogOut> {
    return request(`/runs/${runId}/log?after_seq=${afterSeq}`, { token }).then(
      asJson<LogOut>,
    );
  },

  action(token: string, runId: string, action: RunAction, reason?: string): Promise<Run> {
    return request(`/runs/${runId}/actions`, {
      token,
      method: 'POST',
      body: { action, reason: reason ?? null },
    }).then(asJson<Run>);
  },

  proof(token: string, runId: string): Promise<ProofReport> {
    return request(`/runs/${runId}/proof`, { token }).then(asJson<ProofReport>);
  },

  audit(token: string, runId: string): Promise<AuditOut> {
    return request(`/runs/${runId}/audit`, { token }).then(asJson<AuditOut>);
  },

  verifyAudit(token: string, runId: string): Promise<AuditVerify> {
    return request(`/runs/${runId}/audit/verify`, { token, method: 'POST' }).then(
      asJson<AuditVerify>,
    );
  },

  tamperAudit(token: string, runId: string, restore: boolean): Promise<TamperOut> {
    return request(`/runs/${runId}/audit/tamper`, {
      token,
      method: 'POST',
      body: { restore },
    }).then(asJson<TamperOut>);
  },

  findings(token: string, runId: string): Promise<Finding[]> {
    return request(`/runs/${runId}/security/findings`, { token }).then(
      asJson<Finding[]>,
    );
  },

  scan(token: string, runId: string): Promise<ScanResult> {
    return request(`/runs/${runId}/security/scan`, {
      token,
      method: 'POST',
      body: { scope: 'full' },
    }).then(asJson<ScanResult>);
  },

  updateFindingStatus(token: string, findingId: string, body: { status: string; reason?: string }): Promise<{ id: string; status: string; updated: boolean }> {
    return request(`/security/findings/${findingId}`, {
      token,
      method: 'PATCH',
      body,
    }).then(asJson<{ id: string; status: string; updated: boolean }>);
  },


  policy(token: string): Promise<SecurityPolicy> {
    return request('/security/policy', { token }).then(asJson<SecurityPolicy>);
  },

  isolationCheck(token: string): Promise<IsolationCheck> {
    return request('/security/isolation-check', { token }).then(
      asJson<IsolationCheck>,
    );
  },

  rlsTest(token: string): Promise<RlsResult> {
    return request('/security/rls-test', { token, method: 'POST', body: {} }).then(
      asJson<RlsResult>,
    );
  },

  providers(token: string): Promise<Provider[]> {
    return request('/providers', { token }).then(asJson<Provider[]>);
  },

  usage(token: string): Promise<UsageSummary> {
    return request('/providers/usage?period=30d', { token }).then(
      asJson<UsageSummary>,
    );
  },

  testProvider(token: string, name: string): Promise<ProviderTest> {
    return request(`/providers/${encodeURIComponent(name)}/test`, {
      token,
      method: 'POST',
    }).then(asJson<ProviderTest>);
  },

  saveProviderKey(token: string, name: string, key: string): Promise<ProviderKeyResult> {
    return request(`/providers/${encodeURIComponent(name)}/key`, {
      token,
      method: 'POST',
      body: { key },
    }).then(asJson<ProviderKeyResult>);
  },

  deleteProviderKey(token: string, name: string): Promise<{ revoked: boolean }> {
    return request(`/providers/${encodeURIComponent(name)}/key`, {
      token,
      method: 'DELETE',
    }).then(asJson<{ revoked: boolean }>);
  },

  apis(token: string): Promise<ApiSlot[]> {
    return request('/apis', { token }).then(asJson<ApiSlot[]>);
  },

  testApi(token: string, name: string): Promise<ApiTest> {
    return request(`/apis/${encodeURIComponent(name)}/test`, {
      token,
      method: 'POST',
    }).then(asJson<ApiTest>);
  },

  killApi(token: string, name: string): Promise<ApiAction> {
    return request(`/apis/${encodeURIComponent(name)}/kill`, {
      token,
      method: 'POST',
    }).then(asJson<ApiAction>);
  },

  restoreApi(token: string, name: string): Promise<ApiAction> {
    return request(`/apis/${encodeURIComponent(name)}/restore`, {
      token,
      method: 'POST',
    }).then(asJson<ApiAction>);
  },

  async bundle(token: string, runId: string): Promise<{ blob: Blob; sha: string | null }> {
    const response = await request(`/runs/${runId}/bundle`, { token });
    if (!response.ok) throw await parseError(response);
    return {
      blob: await response.blob(),
      sha: response.headers.get('x-bundle-sha256'),
    };
  },

  verifyBundle(token: string, file: File): Promise<BundleVerify> {
    const form = new FormData();
    form.append('file', file);
    return request('/bundles/verify', { token, form }).then(asJson<BundleVerify>);
  },

  analyze(prompt: string): Promise<AnalyzeResult> {
    return request('/analyze', { method: 'POST', body: { prompt } }).then(
      asJson<AnalyzeResult>,
    );
  },

  getProjectIntelligence(token: string, projectId: string): Promise<ProjectIntelligence> {
    return request(`/projects/${projectId}/intelligence`, { token }).then(
      asJson<ProjectIntelligence>,
    );
  },

  aiReview(
    token: string,
    projectId: string,
    body: { question: string; provider_mode?: string },
  ): Promise<AIReviewResponse> {
    return request(`/projects/${projectId}/ai-review`, {
      token,
      method: 'POST',
      body,
      timeoutMs: 120000,
    }).then(asJson<AIReviewResponse>);
  },

  guidedFix(
    token: string,
    findingId: string,
    opts?: { apply?: boolean; run_tests?: string },
  ): Promise<{ message?: string; diff?: string; applied?: boolean; status?: string }> {
    const params = new URLSearchParams();
    if (opts?.apply) params.set('apply', 'true');
    if (opts?.run_tests) params.set('run_tests', opts.run_tests);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request(`/security/findings/${findingId}/guided-fix${qs}`, {
      token,
      method: 'POST',
    }).then(asJson<{ message?: string; diff?: string; applied?: boolean; status?: string }>);
  },

  fixPrompt(
    token: string,
    findingId: string,
  ): Promise<{ prompt: string; target_files: string[] }> {
    return request(`/security/findings/${findingId}/fix-prompt`, {
      token,
      method: 'POST',
    }).then(asJson<{ prompt: string; target_files: string[] }>);
  },

  getProjectSbom(token: string, projectId: string): Promise<SbomReport> {
    return request(`/projects/${projectId}/sbom`, { token }).then(asJson<SbomReport>);
  },

  compareScans(token: string, runId: string): Promise<Record<string, unknown>> {
    return request(`/runs/${runId}/security/compare`, { token }).then(
      asJson<Record<string, unknown>>,
    );
  },

  getTraces(token: string, runId: string): Promise<{ traces: TraceSpan[] }> {
    return request(`/runs/${runId}/traces`, { token }).then(asJson<{ traces: TraceSpan[] }>);
  },

  getTraceSummary(token: string, runId: string): Promise<TraceSummary> {
    return request(`/runs/${runId}/traces/summary`, { token }).then(asJson<TraceSummary>);
  },

  getImportTree(token: string, importId: string): Promise<ImportTreeResponse> {
    return request(`/imports/${importId}/tree`, { token }).then(asJson<ImportTreeResponse>);
  },

  getImportFile(token: string, importId: string, path: string): Promise<ImportFileResponse> {
    return request(`/imports/${importId}/file?path=${encodeURIComponent(path)}`, { token }).then(
      asJson<ImportFileResponse>,
    );
  },
  getScanHistory(token: string, runId: string): Promise<any[]> {
    return request(`/runs/${runId}/security/scans`, { token }).then(asJson<any[]>);
  },
  startScanJob(token: string, runId: string, scope = 'workspace'): Promise<any> {
    return request(`/runs/${runId}/security/scan-jobs`, { method: 'POST', token, body: { scope } }).then(asJson<any>);
  },
  getScanJob(token: string, jobId: string): Promise<any> {
    return request(`/security/scan-jobs/${jobId}`, { token }).then(asJson<any>);
  },
  cancelScanJob(token: string, jobId: string): Promise<any> {
    return request(`/security/scan-jobs/${jobId}/cancel`, { method: 'POST', token }).then(asJson<any>);
  },
  retryScanJob(token: string, jobId: string): Promise<any> {
    return request(`/security/scan-jobs/${jobId}/retry`, { method: 'POST', token }).then(asJson<any>);
  },
  githubStatus(): Promise<any> {
    return request('/integrations/github/status').then(asJson<any>);
  },
  analyzeGithubPr(token: string, body: { repo_url: string; pr_number: number; post_check_run?: boolean }): Promise<any> {
    return request('/integrations/github/pr/analyze', { token, method: 'POST', body }).then(asJson<any>);
  },
  createGithubFixPr(token: string, body: { repo_url: string; base_branch: string; new_branch: string; file_path: string; file_content: string; commit_message: string; pr_title: string; pr_body?: string }): Promise<any> {
    return request('/integrations/github/fix-pr', { token, method: 'POST', body }).then(asJson<any>);
  },

  imports(token: string, projectId: string): Promise<ImportRecord[]> {
    return request(`/projects/${projectId}/imports`, { token }).then(
      asJson<ImportRecord[]>,
    );
  },

  diffImports(
    token: string,
    projectId: string,
    baseId?: string | null,
    headId?: string | null,
  ): Promise<ImportDiff> {
    const params = new URLSearchParams();
    if (baseId) params.set('base_id', baseId);
    if (headId) params.set('head_id', headId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request(`/projects/${projectId}/imports/diff${qs}`, { token }).then(
      asJson<ImportDiff>,
    );
  },

  uploadImport(token: string, projectId: string, file: File): Promise<ImportRecord> {
    const form = new FormData();
    form.append('file', file);
    return request(`/projects/${projectId}/imports/upload`, {
      token,
      form,
      timeoutMs: 120000,
    }).then(asJson<ImportRecord>);
  },

  githubImport(
    token: string,
    projectId: string,
    url: string,
    ref?: string,
  ): Promise<ImportRecord> {
    return request(`/projects/${projectId}/imports/github`, {
      token,
      method: 'POST',
      body: { url, ref: ref || null },
      timeoutMs: 120000,
    }).then(asJson<ImportRecord>);
  },
};

export function shortId(value: string | null | undefined, length = 8): string {
  if (!value) return '--------';
  return value.replace(/-/g, '').slice(0, length);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429 && error.retryAfter) {
      return `${error.message} Retry in ${error.retryAfter}s.`;
    }
    return error.message;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return 'Request timed out waiting for the backend server.';
    }
    return error.message;
  }
  return 'Something went wrong.';
}

export interface ResolvedSupabaseAuth {
  configured: boolean;
  url: string | null;
  anonKey: string | null;
  demoMode: boolean;
}

export function resolveSupabaseAuth(
  authMeta?: MetaConfig['auth'] | { supabase_url?: string | null; supabase_anon_key?: string | null; demo_mode?: boolean; provider?: string } | null,
  fallbackDemoMode = true,
): ResolvedSupabaseAuth {
  const url =
    authMeta?.supabase_url?.trim() ||
    (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim() ||
    null;
  const anonKey =
    authMeta?.supabase_anon_key?.trim() ||
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim() ||
    null;
  return {
    configured: Boolean(url && anonKey),
    url,
    anonKey,
    demoMode: authMeta?.demo_mode ?? fallbackDemoMode,
  };
}


export function exportRunReportUrl(runId: string, format: 'html'|'json'|'pdf' = 'html'): string {
  return `${API_BASE}/api/runs/${runId}/report?format=${format}`;
}
export function exportFindingsUrl(runId: string, format: 'json'|'sarif' = 'json'): string {
  return `${API_BASE}/api/runs/${runId}/security/findings/export?format=${format}`;
}
export function sbomUrl(projectId: string): string {
  return `${API_BASE}/api/projects/${projectId}/sbom`;
}

export async function downloadAuthorizedFile(
  token: string | null,
  path: string,
  filename: string,
): Promise<void> {
  const response = await request(path, { token });
  if (!response.ok) throw await parseError(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}



