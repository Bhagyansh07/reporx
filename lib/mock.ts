import type { FlowEdge, FlowNode, Spec } from './types';

export const FREE_APIS = [
  { name: 'Gemini', use: 'prompt → spec' },
  { name: 'Groq', use: 'fast step fixes' },
  { name: 'OpenRouter', use: 'fallback model' },
  { name: 'GitHub', use: 'read-only repo import' },
  { name: 'Supabase', use: 'Postgres + Auth + Storage' },
  { name: 'Upstash', use: 'queue + rate limit' },
  { name: 'Cloudflare', use: 'edge preview' },
  { name: 'Vercel', use: 'deploy preview' },
  { name: 'Resend', use: 'build-complete mail' },
  { name: 'Sentry', use: 'errors + tracing' },
];

export function buildSpec(prompt: string): Spec {
  const p = prompt.toLowerCase();
  const clinic = ['clinic', 'doctor', 'patient', 'slot', 'hospital', 'appointment'].some(k => p.includes(k));
  const entities = clinic ? ['Doctor', 'Patient', 'Slot', 'Invoice'] : ['User', 'Project', 'Task', 'Activity'];
  const screens = ['Dashboard', ...entities.slice(0, 3)];
  const risks = clinic
    ? ['patient-data privacy', 'role separation', 'appointment double-booking']
    : ['prompt-injection', 'secret-leak', 'tenant-isolation'];
  const readiness = Math.min(96, 62 + Math.min(30, Math.floor(prompt.length / 4)));

  return {
    app: clinic ? 'Clinic Booking' : 'Workspace App',
    summary: prompt.slice(0, 160),
    screens,
    entities,
    apis: FREE_APIS.map(a => a.name),
    risks,
    readiness,
  };
}

export function buildGraph(spec: Spec): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes: FlowNode[] = [
    { id: 'trigger', kind: 'trigger', label: 'Import / Prompt', detail: 'Build brief + GitHub/folder context received', status: 'queued', output: `source: prompt\nproject: ${spec.app}`, ms: 400 },
    { id: 'analyze', kind: 'analyze', label: 'Analyze', detail: `Parse requirements. Readiness ${spec.readiness}%`, status: 'queued', output: `readiness: ${spec.readiness}%\nrisks: ${spec.risks.length}`, ms: 700 },
    { id: 'spec', kind: 'spec', label: 'Spec Builder', detail: `${spec.screens.length} screens, ${spec.entities.length} entities`, status: 'queued', output: `screens: ${spec.screens.join(', ')}\nentities: ${spec.entities.join(', ')}`, ms: 900 },
    { id: 'schema', kind: 'schema', label: 'Schema', detail: `Generate tables for ${spec.entities.join(', ')}`, status: 'queued', output: spec.entities.map(e => `table ${e.toLowerCase()}s (...)`).join('\n'), ms: 800 },
    { id: 'api', kind: 'api', label: 'API Mesh', detail: `Wire ${spec.apis.length} APIs with fallback`, status: 'queued', output: `live: Gemini, Groq, GitHub, Supabase\nfallback: 6 slots armed`, ms: 850 },
    { id: 'ui', kind: 'ui', label: 'UI Scaffold', detail: `Scaffold ${spec.screens.join(', ')}`, status: 'queued', output: spec.screens.map(s => `route /${s.toLowerCase()}`).join('\n'), ms: 900 },
    { id: 'build', kind: 'build', label: 'Sandbox Build', detail: 'Run generated code inside container caps', status: 'queued', output: `sandbox: container\nfs: scoped\nnetwork: allowlist\ncpu/mem: capped`, ms: 1100 },
    { id: 'test', kind: 'test', label: 'Proof Gate', detail: 'build + lint + smoke + security checks', status: 'queued', output: `build: pass\ntypecheck: pass\nsmoke: 6/6\nsecrets: 0 leaked`, ms: 1000 },
    { id: 'preview', kind: 'preview', label: 'Preview + Audit', detail: 'Publish preview and signed proof bundle', status: 'queued', output: `preview: ready\nbundle: .reporx\naudit: hash-chained`, ms: 600 },
  ];

  const edges: FlowEdge[] = nodes.slice(0, -1).map((s, i) => ({ id: `e-${s.id}-${nodes[i + 1].id}`, source: s.id, target: nodes[i + 1].id }));
  return { nodes, edges };
}

export function initialRun(prompt: string) {
  const spec = buildSpec(prompt);
  return { spec, graph: buildGraph(spec), mode: 'demo' as const };
}
