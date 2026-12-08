'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import { api } from '../lib/api';
import { Badge, Panel, StatusDot, ViewHead, formatDate } from './ui';

function useTokenProject() {
  const w = useWorkspace() as any;
  return { token: w.token as string | null, projectId: w.activeProjectId as string | null, w };
}

export function OverviewView() {
  const { token, projectId, w } = useTokenProject();
  const [intel, setIntel] = useState<any>(null);
  useEffect(() => { if (token && projectId) api.getProjectIntelligence(token, projectId).then(setIntel).catch(()=>{}); }, [token, projectId]);
  return <div className="view">
    <ViewHead code="01" title="Overview" description="Real project state. Nothing here is simulated unless explicitly labeled." />
    <div className="grid2">
      <Panel title="Project">
        <p><strong>{w.activeProject?.name || 'No project selected'}</strong></p>
        <p className="muted small">ID: {projectId || '?'}</p>
        <p className="muted small">Imports: {(w.imports||[]).length} ? Runs: {(w.runs||[]).length}</p>
      </Panel>
      <Panel title="Codebase snapshot (static)">
        {intel ? <div className="muted small">
          <div><strong>Files:</strong> {intel.files} ? <strong>Languages:</strong> {(intel.languages||[]).join(', ')||'unknown'}</div>
          <div><strong>Frameworks:</strong> {(intel.frameworks||[]).map((f:any)=>f.name+` (${f.confidence})`).join(', ')||'none detected'}</div>
          <div><strong>Routes:</strong> {(intel.routes||[]).length} ? <strong>Models:</strong> {(intel.models||[]).length} ? <strong>Symbols:</strong> {(intel.symbols||[]).length}</div>
          <div><strong>Graph:</strong> {(intel.graph?.nodes||[]).length} nodes / {(intel.graph?.edges||[]).length} edges</div>
          {(intel.limitations||[]).slice(0,2).map((l:string)=><div key={l}>? {l}</div>)}
        </div> : <p className="muted small">Select a project and import code to see real intelligence.</p>}
      </Panel>
    </div>
  </div>;
}

function GraphView({ graph }: { graph: any }) {
  const nodes = (graph?.nodes || []).slice(0, 60);
  const edges = (graph?.edges || []).slice(0, 120);
  const W = 900, H = 420;
  // deterministic circular layout by kind
  const groups: Record<string, any[]> = {};
  for (const n of nodes) { (groups[n.kind] = groups[n.kind] || []).push(n); }
  const kinds = Object.keys(groups);
  const pos: Record<string, {x:number;y:number}> = {};
  kinds.forEach((k, gi) => {
    const cx = 140 + (gi % 4) * 200;
    const cy = 100 + Math.floor(gi / 4) * 180;
    const arr = groups[k];
    arr.forEach((n, i) => {
      const r = Math.min(70, 18 + arr.length * 4);
      const a = (Math.PI * 2 * i) / Math.max(1, arr.length);
      pos[n.id] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
  });
  const color = (kind:string) => kind==='route' ? '#c9a227' : kind==='model' ? '#4aa36a' : kind==='external-module' ? '#888' : kind==='directory' ? '#6b8afd' : '#cfd6e4';
  return <div style={{overflow:'auto', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8}}>
    <svg width={W} height={H} style={{background:'rgba(0,0,0,0.12)'}}>
      {edges.map((e:any,i:number)=>{ const a=pos[e.from], b=pos[e.to]; if(!a||!b) return null;
        return <g key={i}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,255,255,0.18)" strokeWidth={1} /><title>{e.kind} ({e.confidence||'n/a'}) {e.evidence||''}</title></g>; })}
      {nodes.map((n:any)=>{ const p=pos[n.id]; if(!p) return null; return <g key={n.id}>
        <circle cx={p.x} cy={p.y} r={10} fill={color(n.kind)} fillOpacity={0.18} stroke={color(n.kind)} />
        <text x={p.x+12} y={p.y+4} fontSize="9" fill="#d7dde7">{String(n.label).slice(0,24)}</text>
        <title>{n.kind}: {n.label} ({n.confidence||'n/a'}) {n.path||n.file||''}</title>
      </g>; })}
    </svg>
  </div>;
}

export function ArchitectureView() {
  const { token, projectId } = useTokenProject();
  const [intel, setIntel] = useState<any>(null);
  const [err, setErr] = useState('');
  const [selected, setSelected] = useState<any>(null);
  useEffect(() => { if (token && projectId) api.getProjectIntelligence(token, projectId).then(setIntel).catch((e:any)=>setErr(e.message||String(e))); }, [token, projectId]);
  const graph = intel?.graph;
  return <div className="view">
    <ViewHead code="02" title="Architecture" description="Static, evidence-based graph from imported source. Not runtime tracing." />
    {err && <p className="boot-error">{err}</p>}
    <Panel title="Architecture graph (real static evidence)">
      {!graph ? <p className="muted small">No import/intelligence loaded.</p> : <>
        <p className="muted small">{graph.nodes?.length||0} nodes ? {graph.edges?.length||0} edges ? mode: {graph.mode} ? simulated: {String(graph.simulated)}. Hover nodes/edges for evidence.</p>
        <GraphView graph={graph} />
        <div style={{marginTop:10, maxHeight:180, overflow:'auto', fontSize:12}}>
          {(graph.edges||[]).slice(0,80).map((e:any,i:number)=><div key={i} className="muted small"><code>{e.from}</code> ? <code>{e.to}</code> <Badge tone={e.confidence==='high'?'good':e.confidence==='medium'?'warn':'muted'}>{e.kind}</Badge> <span className="muted">({e.confidence||'n/a'}; {e.evidence||'n/a'})</span></div>)}
        </div>
      </>}
    </Panel>
    <div className="grid2">
      <Panel title="Routes / Entrypoints">
        <p className="muted small"><strong>Routes</strong></p>
        {(intel?.routes||[]).slice(0,40).map((r:any,i:number)=><div key={i} className="muted small" onClick={()=>setSelected(r)} style={{cursor:'pointer'}}><code>{r.method} {r.path}</code> ? {r.file} <span className="muted">({r.confidence})</span></div>)}
        <p className="muted small" style={{marginTop:10}}><strong>Entrypoints</strong></p>
        {(intel?.entrypoints||[]).slice(0,20).map((e:any,i:number)=><div key={i} className="muted small"><code>{e.file}</code> <span className="muted">({e.confidence})</span></div>)}
      </Panel>
      <Panel title="Models / Selected detail">
        <p className="muted small"><strong>Models</strong></p>
        {(intel?.models||[]).slice(0,40).map((m:any,i:number)=><div key={i} className="muted small" onClick={()=>setSelected(m)} style={{cursor:'pointer'}}><code>{m.name}</code> ? {m.file} <span className="muted">({m.confidence})</span></div>)}
        {selected && <pre className="muted small" style={{marginTop:10, whiteSpace:'pre-wrap'}}>{JSON.stringify(selected, null, 2)}</pre>}
      </Panel>
    </div>
    <Panel title="Limitations (honest)">
      {(intel?.limitations||['No import loaded.']).map((l:string)=><div key={l} className="muted small">? {l}</div>)}
    </Panel>
  </div>;
}

export function RuntimeView() {
  const { token, w } = useTokenProject();
  const runId = w.activeRun?.id;
  const [traces, setTraces] = useState<any>(null);
  async function load(){ if(token && runId) setTraces(await api.getTraces(token, runId)); }
  return <div className="view">
    <ViewHead code="05" title="Runtime Intelligence" description="Shows only real ingested traces. No fake runtime data." />
    <Panel title="Traces">
      <div className="actions" style={{marginBottom:10}}><button className="btn btn-secondary btn-sm" onClick={()=>void load()} disabled={!token||!runId}>Load traces</button></div>
      {!runId && <p className="muted small">Select a run first.</p>}
      {traces && <p className="muted small">Ingested spans: {traces.count}. {traces.count? '':'No runtime data ingested yet.'}</p>}
      {traces?.traces?.slice(0,50).map((t:any)=><div key={t.id} className="muted small"><code>{t.operation}</code> ? {t.service} ? {t.duration_ms}ms ? {t.status}</div>)}
      <p className="muted small" style={{marginTop:10}}>Ingest via POST <code>/api/runs/:id/traces/ingest</code> with OTEL-like spans. External collector config is environment-specific and documented.</p>
    </Panel>
  </div>;
}

export function HistoryView() {
  const { token, projectId, w } = useTokenProject();
  const runId = w.activeRun?.id;
  const [compare, setCompare] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  async function loadCompare(){ if(token && runId) setCompare(await api.compareScans(token, runId)); }
  async function loadReport(){
    if(!token || !runId) return;
    const res = await fetch((process.env.NEXT_PUBLIC_API_URL ?? '') + `/api/runs/${runId}/report?format=json`, { headers: { Authorization: `Bearer ${token}` }});
    setReport(await res.json());
  }
  return <div className="view">
    <ViewHead code="06" title="History & Reports" description="Real run/scan history and exportable reports." />
    <div className="grid2">
      <Panel title="Runs">
        {(w.runs||[]).slice(0,20).map((r:any)=><div key={r.id} className="muted small"><StatusDot tone={r.status==='passed'?'good':r.status==='failed'?'bad':'warn'} /> <code>{r.id.slice(0,8)}</code> {r.status} ? proof {r.proof_score ?? '?'} ? {formatDate(r.started_at)}</div>)}
        {!((w.runs||[]).length) && <p className="muted small">No runs yet.</p>}
      </Panel>
      <Panel title="Reports / Comparison">
        <div className="actions" style={{marginBottom:10}}>
          <button className="btn btn-secondary btn-sm" onClick={()=>void loadReport()} disabled={!token||!runId}>Load report JSON</button>
          <button className="btn btn-subtle btn-sm" onClick={()=>void loadCompare()} disabled={!token||!runId}>Compare scans</button>
          {runId && <a className="btn btn-subtle btn-sm" href={`/api/runs/${runId}/report?format=html`} target="_blank" rel="noreferrer">Open HTML report</a>}
          {runId && <a className="btn btn-subtle btn-sm" href={`/api/runs/${runId}/report?format=pdf`} target="_blank" rel="noreferrer">Open PDF</a>}
          {runId && <a className="btn btn-subtle btn-sm" href={`/api/runs/${runId}/security/findings/export?format=sarif`} target="_blank" rel="noreferrer">SARIF</a>}
        </div>
        {compare && <pre className="muted small" style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(compare,null,2)}</pre>}
        {report && <pre className="muted small" style={{whiteSpace:'pre-wrap', maxHeight:260, overflow:'auto'}}>{JSON.stringify(report,null,2)}</pre>}
      </Panel>
    </div>
  </div>;
}

export function IntegrationsView() {
  const { w } = useTokenProject();
  const meta = w.meta;
  return <div className="view">
    <ViewHead code="07" title="Integrations & Merge Guard" description="Only configured integrations are reported as connected." />
    <div className="grid2">
      <Panel title="Configured status">
        <div className="muted small"><strong>LLM:</strong> {meta?.llm?.live ? `live (${meta.llm.mode})` : 'template/simulated (no key configured)'}</div>
        <div className="muted small"><strong>GitHub:</strong> {meta?.github_configured ? 'configured' : 'not configured (GitHub OAuth/App/webhook required)'}</div>
        <div className="muted small"><strong>OTel/runtime:</strong> endpoint not configured by default; traces appear only when ingested.</div>
        <div className="muted small"><strong>Storage:</strong> {meta?.storage || 'local/ephemeral (depends on env)'}</div>
      </Panel>
      <Panel title="Merge Guard (honest)">
        <p className="muted small">Merge Guard requires a connected GitHub App/webhook and PR payloads. This environment has no GitHub App credentials configured, so PR checks cannot be executed here.</p>
        <p className="muted small">When configured: run real scan on PR head, compare against baseline, and report pass/fail with evidence. Unsupported/unconfigured states are shown as Not Run.</p>
      </Panel>
    </div>
  </div>;
}
