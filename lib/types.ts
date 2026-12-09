export type ViewKey =
  | 'overview'
  | 'projects'
  | 'architecture'
  | 'code_explorer'
  | 'ai_review'
  | 'security'
  | 'merge_guard'
  | 'repair_pack'
  | 'history'
  | 'runtime'
  | 'integrations'
  | 'build'
  | 'audit'
  | 'advanced';

export type NodeLayerCategory = 'frontend' | 'api' | 'backend' | 'data' | 'external';

export interface IntelligenceFramework {
  name: string;
  evidence: string;
  confidence: 'high' | 'medium' | 'low' | string;
}

export interface IntelligenceRoute {
  path: string;
  file: string;
  kind: string;
  method: string;
  line?: number;
  handler?: string;
  evidence: string;
  confidence: string;
}

export interface IntelligenceModel {
  name: string;
  file: string;
  kind: string;
  line?: number;
  fields?: string[];
  evidence: string;
  confidence: string;
}

export interface IntelligenceSymbol {
  name: string;
  kind: string;
  file: string;
  line?: number;
  end_line?: number;
  evidence: string;
  confidence: string;
}

export interface IntelligenceImportRef {
  from: string;
  to: string;
  kind: string;
  evidence: string;
  confidence: string;
  level?: number;
}

export interface IntelligenceCallRef {
  from_file: string;
  from_symbol: string;
  to: string;
  kind: string;
  line?: number;
  evidence: string;
  confidence: string;
}

export interface IntelligenceGraphNode {
  id: string;
  label: string;
  kind: string;
  file?: string;
  path?: string;
  line?: number;
  end_line?: number;
  framework?: string;
  file_count?: number;
  evidence?: string;
  confidence?: string;
  inferred?: boolean;
  description?: string;
  layer?: NodeLayerCategory;
}

export interface IntelligenceGraphEdge {
  from: string;
  to: string;
  kind: string;
  evidence?: string;
  confidence?: string;
  line?: number;
  inferred?: boolean;
}

export interface ProjectIntelligence {
  project_id: string;
  import_id: string | null;
  status: string;
  mode?: string;
  files: number;
  total_bytes?: number;
  languages: string[];
  extensions?: Record<string, number>;
  frameworks: IntelligenceFramework[];
  routes: IntelligenceRoute[];
  models: IntelligenceModel[];
  entrypoints: Array<{ file: string; kind: string; evidence: string; confidence: string }>;
  symbols: IntelligenceSymbol[];
  imports: IntelligenceImportRef[];
  calls?: IntelligenceCallRef[];
  call_edges_count?: number;
  manifests: string[];
  top_directories?: Array<{ name: string; files: number }>;
  codebase_map?: {
    total_files?: number;
    files?: string[];
    languages?: Record<string, number>;
    routes?: IntelligenceRoute[];
    models?: IntelligenceModel[];
  };
  graph: {
    nodes: IntelligenceGraphNode[];
    edges: IntelligenceGraphEdge[];
    mode: string;
    simulated: boolean;
    note?: string;
    node_count?: number;
    edge_count?: number;
  };
  limitations: string[];
  index_meta?: {
    mode: string;
    persisted: boolean;
    source: string;
    files_indexed: number;
    symbols_indexed: number;
    imports_indexed: number;
    calls_indexed: number;
  };
  is_demo_sample?: boolean;
}

export interface ImportTreeEntry {
  name: string;
  path: string;
  type: 'file' | 'dir' | string;
  size?: number | null;
  children?: ImportTreeEntry[];
}

export interface ImportTreeResponse {
  id: string;
  tree: ImportTreeEntry[];
}

export interface ImportFileResponse {
  path: string;
  size?: number;
  truncated?: boolean;
  binary?: boolean;
  content: string;
}

export interface AIReviewResponse {
  answer: string;
  import_id?: string | null;
  provenance?: string | null;
  mode?: string;
  provider?: string;
  model?: string | null;
  model_latency_ms?: number | null;
  simulated?: boolean;
  warning?: string | null;
  context_files?: string[];
  citations?: Array<{ file: string; line?: number; reason?: string }>;
  retrieval?: {
    bytes_scanned?: number;
    chunks_scanned?: number;
  };
  next_actions?: string[];
}

export interface SbomComponent {
  name: string;
  version?: string;
  ecosystem?: string;
  purl?: string;
  source?: string;
}

export interface SbomReport {
  project_id: string;
  import_id?: string | null;
  format: string;
  spec_version: string;
  component_count: number;
  components?: SbomComponent[];
  manifests?: string[];
}

export interface TraceSpan {
  id?: string;
  trace_id: string;
  span_id?: string;
  service: string;
  operation: string;
  duration_ms: number;
  status: string;
  attributes?: Record<string, unknown>;
}

export interface TraceSummary {
  trace_count: number;
  total_spans: number;
  error_count: number;
  latency_ms?: { avg?: number; max?: number };
  services?: Array<{ name: string; span_count: number }>;
  top_operations?: Array<{ name: string; count: number }>;
  correlations?: {
    files_seen_in_trace_attributes?: Array<{ file: string; count: number }>;
    routes_seen_in_trace_attributes?: Array<{ route: string; count: number }>;
    trace_files_to_findings?: Array<{
      trace_file: string;
      span_count: number;
      matching_findings?: Array<{ severity: string; rule: string; line?: number }>;
    }>;
  };
  limitations?: string[];
}

export type AnalysisStageKey =
  | 'reading'
  | 'scanning'
  | 'languages'
  | 'frameworks'
  | 'entrypoints'
  | 'symbols'
  | 'routes_models'
  | 'graph';

export interface AnalysisStageState {
  key: AnalysisStageKey;
  label: string;
  detail: string;
  status: 'pending' | 'active' | 'done' | 'error';
}

export type RunStatus = 'queued' | 'running' | 'blocked' | 'passed' | 'failed' | 'cancelled';
export type NodeStatus =
  | 'queued'
  | 'running'
  | 'blocked'
  | 'passed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface Health {
  status: string;
  service: string;
  version: string;
  env: string;
  demo_mode: boolean;
  database: 'ok' | 'not_configured' | 'error' | string;
  time: string;
}

export interface MetaConfig {
  app: string;
  version: string;
  env: string;
  demo_mode: boolean;
  features: {
    auth: boolean;
    database: boolean;
    queue: boolean;
    inline_worker: boolean;
    turnstile: boolean;
    ai_gateway: boolean;
    r2: boolean;
    sentry: boolean;
    rate_limits: boolean;
  };
  providers: Record<string, boolean>;
  limits: {
    requests_per_minute: number;
    runs_per_hour: number;
    imports_per_hour: number;
  };
  edge: Record<string, unknown>;
  storage: string;
  scanners?: {
    builtin_sast: boolean;
    gitleaks: boolean;
    semgrep: boolean;
    trivy: boolean;
    osv_scanner: boolean;
    trivy_mode: string;
  };
  llm: {
    mode: string;
    live: boolean;
    ollama_configured: boolean;
    ollama_model: string;
  };
  auth?: {
    provider: 'supabase' | 'demo';
    supabase_url: string | null;
    supabase_anon_key: string | null;
    demo_mode: boolean;
  };
  api_slots: string[];
  llm_providers: string[];
  service_slots: string[];
  policy: string;
}

export interface SessionUser {
  id: string;
  email: string;
  display_name: string | null;
  tenant_id: string;
  role: string;
  demo: boolean;
}

export interface DemoToken {
  access_token: string;
  token_type: string;
  expires_in: number;
  demo: boolean;
  user: SessionUser;
}

export interface Tenant {
  id: string;
  name: string;
  plan: string;
  created_at: string | null;
  role: string;
}

export interface Project {
  id: string;
  name: string;
  template: string | null;
  stack: Record<string, unknown>;
  deadline: string | null;
  team_size: number | null;
  created_at: string | null;
}

export interface SpecEntity {
  name: string;
  fields: string[];
}

export interface ApiMapEntry {
  method: string;
  path: string;
  purpose: string;
}

export interface RiskEntry {
  risk: string;
  mitigation: string;
}

export interface SpecBundle {
  project_id: string;
  requirements_md: string;
  design_md: string;
  tasks_md: string;
  entities: SpecEntity[];
  screens: string[];
  api_map: ApiMapEntry[];
  risks: RiskEntry[];
  open_questions: Array<{ id: string; question: string }>;
  readiness: number;
  version: number;
  simulated: boolean;
}

export interface SpecCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  evidence: Record<string, unknown>;
}

export interface ChecksOut {
  project_id: string;
  readiness: number;
  checks: SpecCheck[];
}

export interface Run {
  id: string;
  project_id: string;
  status: RunStatus;
  mode: string;
  readiness: number;
  proof_score: number | null;
  cursor: string | null;
  node_count: number;
  passed_count: number;
  started_at: string | null;
  finished_at: string | null;
  tokens: number;
  ms: number;
  cost_usd: string | number;
  parent_run_id: string | null;
}

export interface RunNode {
  id: string;
  key: string;
  label: string;
  kind: string;
  status: NodeStatus;
  detail: string | null;
  output: string | null;
  evidence: Array<Record<string, unknown>>;
  tokens: number;
  ms: number;
  cost_usd: string | number;
  approval_required: boolean;
  findings_count: number;
  seq: number;
}

export interface LogLine {
  seq: number;
  ts: string;
  type: string;
  node_key: string | null;
  payload: Record<string, unknown>;
  message: string;
}

export interface LogOut {
  lines: LogLine[];
  next_seq: number;
}

export interface ProofCheck {
  id: string;
  label: string;
  weight: number;
  earned: number;
  status: string;
  evidence: Record<string, unknown>;
}

export interface ProofReport {
  run_id: string;
  score: number;
  checks: ProofCheck[];
  signature: string | null;
  key_id: string | null;
  generated_at: string;
  simulated: boolean;
}

export interface AuditEvent {
  seq: number;
  type: string;
  node_key: string | null;
  payload: Record<string, unknown>;
  prev_hash: string;
  hash: string;
  ts: string;
}

export interface AuditOut {
  run_id: string;
  chain_ok: boolean;
  head_hash: string;
  event_count: number;
  events: AuditEvent[];
}

export interface AuditVerify {
  run_id: string;
  chain_ok: boolean;
  broken_at: number | null;
  event_count: number;
  head_hash: string;
}

export interface TamperOut {
  run_id: string;
  tampered: boolean;
  restored: boolean;
  seq: number | null;
  chain_ok: boolean;
}

export interface Finding {
  id: string;
  run_id: string;
  node_key: string | null;
  scanner: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  rule: string;
  file: string | null;
  line: number | null;
  snippet: string | null;
  message: string;
  fix_prompt_preview: string | null;
  status: string;
  created_at: string | null;
}

export interface ScanResult {
  scan_id: string;
  run_id: string;
  scope: string;
  status: string;
  findings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  duration_ms: number;
  blocked: boolean;
  simulated: boolean;
}

export interface SecurityPolicy {
  egress_allowlist: string[];
  scan_policy: Record<string, unknown>;
  approval_rules: Record<string, unknown>;
  updated_at: string | null;
  simulated: boolean;
}

export interface IsolationCheck {
  rows_visible: number;
  tenants_checked: number;
  tables_checked: number;
  passed: boolean;
  simulated: boolean;
}

export interface RlsResult {
  passed: boolean;
  tables_checked: number;
  violations: string[];
  simulated: boolean;
}

export interface Provider {
  name: string;
  kind: 'llm' | 'service';
  models: string[];
  key_ref: string | null;
  has_key: boolean;
  key_last4: string | null;
  status: 'live' | 'configured' | 'mock' | 'down' | 'unconfigured';
  fallback: string | null;
  latency_ms: number | null;
  last_call_at: string | null;
  quota_used: number;
  quota_limit: number | null;
  simulated: boolean;
}

export interface ApiSlot {
  name: string;
  purpose: string | null;
  status: 'live' | 'mock' | 'down' | 'unconfigured';
  fallback: string | null;
  key_ref: string | null;
  quota_used: number;
  quota_limit: number | null;
  latency_ms: number | null;
  last_call_at: string | null;
  simulated: boolean;
}

export interface ProviderTest {
  ok: boolean;
  latency_ms: number;
  model: string | null;
  note: string;
  simulated: boolean;
}

export interface ApiTest {
  name: string;
  ok: boolean;
  latency_ms: number;
  status_code: number | null;
  note: string;
  simulated: boolean;
}

export interface ApiAction {
  name: string;
  status: string;
  killed: boolean;
  restored: boolean;
  simulated: boolean;
}

export interface ProviderKeyResult {
  provider: string;
  has_key: boolean;
  key_last4: string | null;
  status: string;
  simulated: boolean;
}

export interface UsageSummary {
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  by_model: Array<{
    provider: string;
    model: string;
    tokens_in: number;
    tokens_out: number;
    cost_usd: number;
    calls: number;
  }>;
  period: string;
  simulated: boolean;
}

export interface ImportRecord {
  id: string;
  kind: string;
  source: string | null;
  file_count: number;
  total_bytes: number;
  languages: string[];
  secret_findings: number;
  taint_findings: number;
  status: string;
  created_at: string | null;
}

export interface ImportRef {
  id: string;
  kind: string;
  source: string | null;
  status: string;
  file_count: number;
  total_bytes: number;
  created_at: string | null;
}

export interface ImportFileDiff {
  path: string;
  status: string;
  base_size: number | null;
  head_size: number | null;
  base_sha256: string | null;
  head_sha256: string | null;
}

export interface ImportDiff {
  base: ImportRef;
  head: ImportRef;
  summary: Record<string, number>;
  bytes_delta: number;
  files: ImportFileDiff[];
  truncated: boolean;
}

export interface AnalyzeSpec {
  app: string;
  summary: string;
  screens: string[];
  entities: string[];
  apis: string[];
  risks: string[];
  readiness: number;
}

export interface AnalyzeResult {
  spec: AnalyzeSpec;
  graph: {
    nodes: Array<{ id: string; label: string; detail: string; status: string }>;
    edges: Array<{ id: string; source: string; target: string }>;
  };
  mode: 'demo' | 'live';
}

export interface BundleVerify {
  valid: boolean;
  run_id: string | null;
  score: number | null;
  chain_ok: boolean;
  broken_at: number | null;
  signature_ok: boolean;
  files_ok: boolean;
  node_count: number;
  checks: number;
  findings_summary: Record<string, number>;
  reason: string | null;
}
