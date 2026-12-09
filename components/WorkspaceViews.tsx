'use client';

import { useEffect, useState } from 'react';
import { useWorkspace } from '../lib/workspace';
import { api, downloadAuthorizedFile, errorMessage } from '../lib/api';
import { Badge, Button, Panel, StatusDot, ViewHead, formatDate } from './ui';

function useTokenProject() {
  const w = useWorkspace() as any;
  return { token: w.token as string | null, projectId: w.activeProjectId as string | null, w };
}

export function OverviewView() {
  const { token, projectId, w } = useTokenProject();
  const [intel, setIntel] = useState<any>(null);
  useEffect(() => {
    if (token && projectId) {
      api.getProjectIntelligence(token, projectId).then(setIntel).catch(() => {});
    }
  }, [token, projectId]);

  return <div className="view">
    <ViewHead code="Overview" title="Project Overview" description="Real project state, static intelligence summary, and scan evidence." />
    <div className="grid2">
      <Panel title="Project">
        {w.activeProject && <p><strong>{w.activeProject.name}</strong></p>}
        <p className="muted small">ID: {projectId || '—'}</p>
        <p className="muted small">Imports: {(w.imports || []).length} · Runs: {(w.runs || []).length}</p>
        <p className="muted small" style={{ marginTop: 8 }}>Use Home / Import to bring in a GitHub repo or ZIP archive, then explore the System Map and Code Explorer.</p>
      </Panel>
      <Panel title="Codebase snapshot (static)">
        {intel ? <div className="muted small">
          <div><strong>Files:</strong> {intel.files ?? 0}</div>
          <div><strong>Languages:</strong> {(intel.languages || []).join(', ') || 'unknown'}</div>
          <div><strong>Routes:</strong> {(intel.routes || []).length} · <strong>Models:</strong> {(intel.models || []).length}</div>
          <div><strong>Graph:</strong> {(intel.graph?.nodes || []).length} nodes · {(intel.graph?.edges || []).length} edges</div>
          <div style={{ marginTop: 8 }}><Badge tone={intel.status === 'indexed' || intel.status === 'ready' ? 'good' : 'warn'}>{intel.status || 'unknown'}</Badge> <span className="muted">mode: {intel.graph?.mode || intel.mode || 'static'}</span></div>
        </div> : <p className="muted">Select or import a project to load indexed codebase intelligence.</p>}
      </Panel>
    </div>
    <Panel title="Latest scan evidence">
      {w.scan ? <div className="muted small">
        <div>Status: <Badge tone={w.scan.status==='passed'?'good':w.scan.status==='blocked'?'bad':'warn'}>{w.scan.status}</Badge> · simulated: {String(w.scan.simulated ?? false)}</div>
        <div>Findings: C {w.scan.critical} / H {w.scan.high} / M {w.scan.medium} / L {w.scan.low}</div>
        <div>Scanners: {(w.scan.scanners||[]).map((s:any)=>`${s.name}:${s.status}${s.real===false?'(not-run)':''}`).join(', ') || 'none'}</div>
        <div className="muted" style={{marginTop:6}}>Evidence: {w.scan.message || w.scan.warning || 'See scanner statuses for real execution details.'}</div>
      </div> : <p className="muted">No scan run in this session. Run a scan from Security &amp; Quality.</p>}
    </Panel>
    <Panel title="Limitations (honest)">
      <ul className="list">
        {(intel?.limitations?.length ? intel.limitations : [
          'Architecture/graph is static extraction (AST/heuristics), not a full compiler/runtime index.',
          'AI review is context-grounded only when a real LLM provider is configured; otherwise it is explicitly labeled fallback.',
          'Guided fixes are reviewable plans/applied only to an isolated temp copy; original import is never mutated automatically.',
          'Runtime view shows only real ingested OpenTelemetry traces; no fake runtime graph is generated.',
          'GitHub PR/Merge Guard actions require configured credentials and are shown as unavailable when not configured.',
        ]).slice(0,8).map((x:string,i:number)=><li key={i}>{x}</li>)}
      </ul>
    </Panel>
  </div>;
}

export function ArchitectureView() {
  const { token, projectId, w } = useTokenProject();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [fileContent, setFileContent] = useState<any>(null);
  useEffect(() => { if (token && projectId) api.getProjectIntelligence(token, projectId).then(setData).catch(e=>setErr(String(e))); }, [token, projectId]);
  const graph = data?.graph || {nodes:[], edges:[]};
  const m = { routes: data?.routes||[], models: data?.models||[], dependencies: { external: (data?.imports||[]).map((x:any)=>x.to).filter((v:any,i:number,a:any[])=>typeof v==='string' && !v.startsWith('.') && a.indexOf(v)===i).slice(0,50) } };
  const nodes = (graph.nodes||[]).filter((n:any)=>!filter || JSON.stringify(n).toLowerCase().includes(filter.toLowerCase()));
  const edges = (graph.edges||[]).filter((e:any)=>!filter || JSON.stringify(e).toLowerCase().includes(filter.toLowerCase()));
  const loadFile = async (path?: string) => {
    if (!token || !projectId || !path) return;
    try {
      const imports = await api.imports(token, projectId);
      const latest = (imports||[])[0];
      if (!latest) { setFileContent({error:'No import found'}); return; }
      const f = await api.getImportFile(token, latest.id, path);
      setFileContent(f);
    } catch (e:any) { setFileContent({error:String(e?.message||e)}); }
  };
  return <div className="view">
    <ViewHead code="02" title="Architecture" description="Static architecture extracted from imported code (AST/heuristics). Inferred relationships are labeled. Click a node for drill-down." />
    {!projectId && <Panel title="Select a project"><p className="muted">Open Home / Import to select or import a repository.</p></Panel>}
    {err && <Panel title="Error"><pre className="code-block">{err}</pre></Panel>}
    {data && <>
      <div className="grid2">
        <Panel title="Graph (real extracted)" actions={<input className="input" style={{maxWidth:260}} placeholder="Filter nodes/edges..." value={filter} onChange={e=>setFilter(e.target.value)} />}>
          <div className="muted small">Nodes: {graph.nodes?.length||0} · Edges: {graph.edges?.length||0} · {(graph.edges||[]).filter((e:any)=>e.inferred).length} inferred (labeled)</div>
          <div className="graph-list">
            {nodes.slice(0,120).map((n:any)=> <button key={n.id} className="graph-node" style={{textAlign:'left', cursor:'pointer', width:'100%'}} onClick={()=>{ setSelected(n); setFileContent(null); if(n.file||n.path) void loadFile(n.file||n.path); }}>
              <span className="mono">{String(n.kind||'node')}</span> · {n.label}
              <div className="muted small">{n.file||n.path||''}{n.line?`:${n.line}`:''}{n.framework?` · ${n.framework}`:''}{n.inferred?' · inferred':''}</div>
            </button>)}
            {nodes.length===0 && <div className="muted small">No nodes match the filter.</div>}
          </div>
        </Panel>
        <Panel title="Node drill-down / source">
          {!selected ? <p className="muted">Click a node to inspect evidence and source location.</p> : <div className="muted small">
            <div><strong>{selected.label}</strong> <Badge tone={selected.inferred?'warn':'good'}>{selected.inferred?'inferred':'evidence'}</Badge></div>
            <div>Kind: <span className="mono">{selected.kind}</span></div>
            <div>File: <span className="mono">{selected.file||selected.path||'n/a'}</span>{selected.line?`:${selected.line}`:''}</div>
            <div>Evidence: {selected.evidence || 'n/a'} · Confidence: {selected.confidence || 'n/a'}</div>
          </div>}
          {fileContent?.content && <pre className="code-block" style={{marginTop:10, maxHeight:260}}>{String(fileContent.content).split('\n').slice(Math.max(0,(selected?.line||1)-20), (selected?.line||1)+40).join('\n')}</pre>}
          {fileContent?.error && <p className="muted" style={{marginTop:8}}>{fileContent.error}</p>}
          <div style={{marginTop:10}}><strong className="muted small">Relationships</strong>
            <ul className="list">{edges.filter((e:any)=>selected && (e.from===selected.id || e.to===selected.id)).slice(0,40).map((e:any,i:number)=><li key={i}><span className="mono">{e.from}</span> → <span className="mono">{e.to}</span> <span className="muted">({e.kind}{e.inferred?' · inferred':''})</span></li>)}</ul>
          </div>
        </Panel>
      </div>
      <div className="grid2">
        <Panel title="Routes / entrypoints">
          <ul className="list">{(m.routes||[]).slice(0,50).map((r:any,i:number)=><li key={i}><span className="mono">{r.framework}</span> {r.method||''} {r.path} <span className="muted">({r.file}{r.line?':'+r.line:''}{r.handler?' ? '+r.handler:''})</span></li>)}{(!m.routes||m.routes.length===0)&&<li className="muted">No routes detected by static scan.</li>}</ul>
        </Panel>
        <Panel title="Data models / imports">
          <div className="muted small">Models</div>
          <ul className="list">{(m.models||[]).slice(0,40).map((mo:any,i:number)=><li key={i}><span className="mono">{mo.kind}</span> {mo.name} <span className="muted">({mo.file})</span></li>)}{(!m.models||m.models.length===0)&&<li className="muted">No models detected.</li>}</ul>
          <div className="muted small" style={{marginTop:8}}>External deps (sample)</div>
          <div className="chips">{(m.dependencies?.external||[]).slice(0,50).map((d:string)=><span key={d} className="chip">{d}</span>)}</div>
        </Panel>
      </div>
      <Panel title="Limitations / evidence">
        <ul className="list">{(data.limitations||[]).map((x:string,i:number)=><li key={i}>{x}</li>)}</ul>
        <p className="muted small">Mode: {graph.mode || data.mode} · Symbols: {data.index_meta?.symbols_indexed ?? (data.symbols||[]).length} · Calls: {data.index_meta?.calls_indexed ?? (data.calls||[]).length} · Call edges: {data.call_edges_count ?? 0}</p>
      </Panel>
    </>}
  </div>;
}

export function HistoryView() {
  const { token, projectId, w } = useTokenProject();
  const [scans, setScans] = useState<any[]>([]);
  const [cmp, setCmp] = useState<any>(null);
  const [exportErr, setExportErr] = useState<string | null>(null);
  useEffect(() => {
    const runId = w.activeRun?.id;
    if (token && runId) { api.getScanHistory(token, runId).then(setScans).catch(()=>{}); api.compareScans(token, runId).then(setCmp).catch(()=>{}); }
  }, [token, w.activeRun?.id]);
  return <div className="view">
    <ViewHead code="06" title="History & Reports" description="Real scan/run history from the database. Comparisons use stored per-scan snapshots when available." />
    <div className="grid2">
      <Panel title="Runs">
        <ul className="list">{(w.runs||[]).slice(0,20).map((r:any)=><li key={r.id}><span className="mono">{String(r.id).slice(0,8)}</span> · <Badge tone={r.status==='passed'?'good':r.status==='blocked'?'bad':'warn'}>{r.status}</Badge> <span className="muted">{formatDate(r.started_at)}</span></li>)}{(!w.runs||w.runs.length===0)&&<li className="muted">No runs yet.</li>}</ul>
      </Panel>
      <Panel title="Scan history (active run)">
        <ul className="list">{scans.map((s:any)=><li key={s.id}><span className="mono">{String(s.id).slice(0,8)}</span> · {s.scope} · <StatusDot tone={s.status==='passed'?'good':s.status==='blocked'?'bad':'warn'} /> {s.status} · {s.critical}C/{s.high}H/{s.medium}M/{s.low}L · {formatDate(s.created_at)}</li>)}{scans.length===0&&<li className="muted">No scans yet. Run a scan from Security &amp; Quality.</li>}</ul>
      </Panel>
    </div>
    <Panel title="Baseline comparison (latest two scans)">
      {cmp ? <div className="muted small">
        <div>Status: <Badge tone={cmp.status==='snapshot_diff'?'good':'warn'}>{cmp.status}</Badge></div>
        <div>Baseline: <span className="mono">{String(cmp.baseline_scan_id||'').slice(0,8)}</span> · Current: <span className="mono">{String(cmp.current_scan_id||'').slice(0,8)}</span></div>
        <div style={{marginTop:6}}>New: {cmp.summary?.new ?? 0} · Resolved: {cmp.summary?.resolved ?? 0} · Recurring: {cmp.summary?.recurring ?? 0}</div>
        {cmp.baseline && <div className="muted">Baseline: {cmp.baseline.critical}C/{cmp.baseline.high}H/{cmp.baseline.medium}M/{cmp.baseline.low}L</div>}
        {cmp.current && <div className="muted">Current: {cmp.current.critical}C/{cmp.current.high}H/{cmp.current.medium}M/{cmp.current.low}L</div>}
        {(cmp.limitations||[]).length>0 && <div style={{marginTop:8}}><strong>Limitations:</strong> {(cmp.limitations||[]).join(' ')}</div>}
      </div> : <p className="muted">Select a run with scans to compare.</p>}
    </Panel>
    <Panel title="Reports / exports">
      <p className="muted small">Exports are evidence-based. HTML/JSON/PDF report endpoints return real scan data; PDF requires reportlab on the server (otherwise API returns an honest 503).</p>
      <div className="actions" style={{marginTop:10, flexWrap:'wrap'}}>
        {w.activeRun?.id && <Button size="sm" variant="subtle" onClick={() => { setExportErr(null); void downloadAuthorizedFile(token, `/runs/${w.activeRun.id}/report?format=html`, `report-${w.activeRun.id.slice(0,8)}.html`).catch((e:unknown)=>setExportErr(errorMessage(e))); }}>Report HTML</Button>}
        {w.activeRun?.id && <Button size="sm" variant="subtle" onClick={() => { setExportErr(null); void downloadAuthorizedFile(token, `/runs/${w.activeRun.id}/report?format=json`, `report-${w.activeRun.id.slice(0,8)}.json`).catch((e:unknown)=>setExportErr(errorMessage(e))); }}>Report JSON</Button>}
        {w.activeRun?.id && <Button size="sm" variant="subtle" onClick={() => { setExportErr(null); void downloadAuthorizedFile(token, `/runs/${w.activeRun.id}/security/findings/export?format=sarif`, `findings-${w.activeRun.id.slice(0,8)}.sarif.json`).catch((e:unknown)=>setExportErr(errorMessage(e))); }}>Findings SARIF</Button>}
        {projectId && token && <Button size="sm" variant="subtle" onClick={() => { setExportErr(null); void downloadAuthorizedFile(token, `/projects/${projectId}/sbom`, `sbom-${projectId.slice(0,8)}.json`).catch((e:unknown)=>setExportErr(errorMessage(e))); }}>Download SBOM</Button>}
      </div>
      {exportErr && <p className="inline-error" style={{marginTop:10}}>{exportErr}</p>}
    </Panel>
  </div>;
}

export function RuntimeView() {
  const { token, w } = useTokenProject();
  const [traces, setTraces] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [err, setErr] = useState<string|null>(null);
  const runId = w.activeRun?.id;
  useEffect(() => {
    if (token && runId) {
      api.getTraces(token, runId).then(d=>setTraces(d.traces||[])).catch(e=>setErr(String(e)));
      api.getTraceSummary(token, runId).then(setSummary).catch(()=>{});
    }
  }, [token, runId]);
  return <div className="view">
    <ViewHead code="05" title="Runtime & Observability" description="Shows real ingested OpenTelemetry-compatible traces only. No simulated runtime graphs." />
    {!runId && <Panel title="No active run"><p className="muted">Select a run to view traces.</p></Panel>}
    {err && <Panel title="Trace load error"><pre className="code-block">{err}</pre></Panel>}
    <div className="grid2">
      <Panel title="Ingested spans">
        {traces.length===0 ? <p className="muted">No traces ingested yet. POST real OTEL-like spans to <span className="mono">/api/runs/{'{run_id}'}/traces</span>.</p> :
          <ul className="list">{traces.slice(0,60).map((t:any,i:number)=><li key={t.id||i} style={{marginBottom:8}}><span className="mono">{String(t.trace_id).slice(0,12)}</span> · <span className="mono">{t.service}</span> · {t.operation} · {t.duration_ms}ms · <Badge tone={String(t.status).toLowerCase()==='ok'?'good':'warn'}>{t.status}</Badge></li>)}</ul>}
        <p className="muted small" style={{marginTop:8}}>Spans shown: {Math.min(traces.length,60)} / {traces.length} (real ingested only).</p>
      </Panel>
      <Panel title="Runtime summary / correlation">
        {summary ? <div className="muted small">
          <div>Traces: {summary.trace_count} · Spans: {summary.total_spans} · Errors: {summary.error_count}</div>
          <div>Latency: avg {summary.latency_ms?.avg ?? 0}ms / max {summary.latency_ms?.max ?? 0}ms</div>
          <div style={{marginTop:8}}><strong>Services</strong></div>
          <ul className="list">{(summary.services||[]).map((s:any)=><li key={s.name}><span className="mono">{s.name}</span> · {s.span_count} spans</li>)}</ul>
          <div style={{marginTop:8}}><strong>Top operations</strong></div>
          <ul className="list">{(summary.top_operations||[]).slice(0,8).map((s:any)=><li key={s.name}><span className="mono">{s.name}</span> · {s.count}</li>)}</ul>
          {(summary.correlations?.files_seen_in_trace_attributes||[]).length>0 && <><div style={{marginTop:8}}><strong>Trace-file correlations (from span attrs)</strong></div><ul className="list">{summary.correlations.files_seen_in_trace_attributes.map((x:any)=><li key={x.file}><span className="mono">{x.file}</span> ({x.count})</li>)}</ul></>}
          {(summary.correlations?.routes_seen_in_trace_attributes||[]).length>0 && <><div style={{marginTop:8}}><strong>Trace-route correlations</strong></div><ul className="list">{summary.correlations.routes_seen_in_trace_attributes.map((x:any,i:number)=><li key={i}><span className="mono">{x.route}</span> ({x.count})</li>)}</ul></>}
          {(summary.correlations?.trace_files_to_findings||[]).length>0 && <><div style={{marginTop:8}}><strong>Trace files → findings (evidence-based)</strong></div><ul className="list">{summary.correlations.trace_files_to_findings.map((c:any,i:number)=><li key={i}><span className="mono">{c.trace_file}</span> · {c.span_count} span(s)<div className="muted small">{(c.matching_findings||[]).slice(0,4).map((f:any)=>`${f.severity}:${f.rule}${f.line?':'+f.line:''}`).join(' · ') || 'no match'}</div></li>)}</ul></>}
          {(summary.limitations||[]).length>0 && <p className="muted small" style={{marginTop:8}}>{summary.limitations.join(' ')}</p>}
        </div> : <p className="muted">No summary yet.</p>}
      </Panel>
    </div>
  </div>;
}

export function IntegrationsView() {
  const { token, w } = useTokenProject();
  const meta = w.meta;
  const [repoUrl, setRepoUrl] = useState('https://github.com/owner/repo');
  const [prNumber, setPrNumber] = useState('1');
  const [gh, setGh] = useState<any>(null);
  const [postCheckRun, setPostCheckRun] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.githubStatus().then((s)=>setGh((g:any)=>({...(g||{}), status:s}))).catch(()=>{}); }, []);
  const runPr = async () => {
    if (!token) { setErr('Sign in/demo token required.'); return; }
    setBusy(true); setErr(null);
    try { setGh(await api.analyzeGithubPr(token, { repo_url: repoUrl, pr_number: Number(prNumber), post_check_run: postCheckRun })); }
    catch(e:any){ setErr(String(e?.message||e)); }
    finally { setBusy(false); }
  };
  return <div className="view">
    <ViewHead code="07" title="Integrations" description="Real integration status from server config. Missing credentials are shown as unavailable/not configured." />
    <div className="grid2">
      <Panel title="Configured status">
        <ul className="list">
          <li>Auth: <Badge tone={meta?.features?.auth?'good':'warn'}>{meta?.features?.auth ? (meta?.auth?.provider || 'configured') : 'demo / not configured'}</Badge></li>
          <li>Database: <Badge tone={meta?.features?.database?'good':'warn'}>{meta?.features?.database?'configured':'not configured'}</Badge></li>
          <li>LLM: <Badge tone={meta?.llm?.live?'good':'warn'}>{meta?.llm?.live ? `live (${meta.llm.mode})` : 'not configured / fallback'}</Badge></li>
          <li>GitHub: <Badge tone={(meta?.providers as any)?.github || gh?.configured ?'good':'muted'}>{((meta?.providers as any)?.github || gh?.configured)?'configured':'not configured'}</Badge></li>
          <li>Sentry: <Badge tone={meta?.features?.sentry?'good':'muted'}>{meta?.features?.sentry?'configured':'not configured'}</Badge></li>
          <li>Queue/Redis: <Badge tone={meta?.features?.queue?'good':'muted'}>{meta?.features?.queue?'configured':'not configured'}</Badge></li>
          <li>Object storage (R2): <Badge tone={meta?.features?.r2?'good':'muted'}>{meta?.features?.r2?'configured':'not configured'}</Badge></li>
          <li>Scanners (local binaries): semgrep={(meta?.scanners as any)?.semgrep?'yes':'no'}, gitleaks={(meta?.scanners as any)?.gitleaks?'yes':'no'}, trivy={(meta?.scanners as any)?.trivy?'yes':'no'}</li>
        </ul>
      </Panel>
      <Panel title="What works now / what needs keys">
        <ul className="list">
          <li><strong>Works now:</strong> demo auth, project import, real local scan rules, findings lifecycle, reports, static intelligence graph/index, guided-fix isolated-copy apply, real trace ingest/summary, async scan jobs (best-effort in-process).</li>
          <li><strong>Needs env/keys:</strong> Supabase hosted auth, real LLM review, GitHub PR/Merge Guard token+checks permission, deployed URL/CORS, Sentry/queue/storage, scanner binaries in deploy image.</li>
          <li><strong>Safety:</strong> secrets/keys are never printed; set them in Render/Supabase env settings.</li>
        </ul>
      </Panel>
    </div>
    <Panel title="GitHub PR analysis / Merge Guard">
      <p className="muted small">Runs real GitHub API PR fetch + deterministic diff analysis when <code>GITHUB_TOKEN</code> is configured. No fake PR checks.</p>
      <div style={{display:'grid', gap:10, gridTemplateColumns:'1fr 160px auto', alignItems:'end'}}>
        <label className="field"><span className="field-label">Repository URL</span><input className="input" value={repoUrl} onChange={e=>setRepoUrl(e.target.value)} /></label>
        <label className="field"><span className="field-label">PR number</span><input className="input" value={prNumber} onChange={e=>setPrNumber(e.target.value)} /></label>
        <Button size="sm" variant="primary" onClick={()=>void runPr()} loading={busy}>Analyze PR</Button>
      </div>
      <label className="muted small" style={{display:'flex', gap:8, alignItems:'center', marginTop:10}}>
        <input type="checkbox" checked={postCheckRun} onChange={e=>setPostCheckRun(e.target.checked)} />
        Attempt to post GitHub Check Run (requires token with checks:write; reports honest error if not permitted)
      </label>
      {err && <p className="muted" style={{color:'#c4513d', marginTop:10}}>{err}</p>}
      {gh?.analysis?.merge_guard && <div style={{marginTop:12}}>
        <Badge tone={gh.analysis.merge_guard.recommendation==='block'?'bad': gh.analysis.merge_guard.recommendation==='review'?'warn':'good'}>
          Merge guard: {gh.analysis.merge_guard.recommendation}
        </Badge>
        <p className="muted small" style={{marginTop:8}}>{gh.analysis.merge_guard.reason}</p>
        <p className="muted small">Findings: {gh.analysis?.summary?.total ?? 0} (critical {gh.analysis?.summary?.critical ?? 0}, high {gh.analysis?.summary?.high ?? 0}, medium {gh.analysis?.summary?.medium ?? 0}, low {gh.analysis?.summary?.low ?? 0})</p>
        {gh.check_run && <p className="muted small">Check run: <span className="mono">{gh.check_run.status}</span>{gh.check_run.html_url ? <> · <a href={gh.check_run.html_url} target="_blank" rel="noreferrer">open</a></> : null}{gh.check_run.message ? ` · ${gh.check_run.message}` : ''}</p>}
      </div>}
      {gh && <pre className="code-block" style={{marginTop:12}}>{JSON.stringify(gh, null, 2)}</pre>}
      <p className="muted small" style={{marginTop:10}}>Webhook endpoint: <code>/api/integrations/github/webhook</code> (signature-verified when <code>GITHUB_WEBHOOK_SECRET</code> is set). Check-run posting is attempted only when requested and requires token permission (checks:write); failures are returned honestly.</p>
    </Panel>
  </div>;
}
