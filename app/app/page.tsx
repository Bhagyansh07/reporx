'use client';

import { useEffect, useState } from 'react';
import AdvancedView from '../../components/AdvancedView';
import BuildView from '../../components/BuildView';
import ProjectsView from '../../components/ProjectsView';
import Shell from '../../components/Shell';
import { ArchitectureView, HistoryView, IntegrationsView, OverviewView, RuntimeView } from '../../components/WorkspaceViews';
import { WorkspaceProvider, useWorkspace } from '../../lib/workspace';
import type { ViewKey } from '../../lib/types';
import SecurityView from '../../components/SecurityView';
import AuditView from '../../components/AuditView';
import { api } from '../../lib/api';
import { Badge, Button, Panel, ViewHead } from '../../components/ui';

function AiReviewView() {
  const w = useWorkspace() as any;
  const token = w.token as string | null;
  const projectId = w.activeProjectId as string | null;
  const [question, setQuestion] = useState('What are the highest-risk security and reliability issues in this codebase?');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    if (!token || !projectId) return;
    setBusy(true); setErr(null);
    try { setResult(await api.aiReview(token, projectId, { question })); }
    catch (e: any) { setErr(String(e?.message || e)); }
    finally { setBusy(false); }
  };
  return <div className="view">
    <ViewHead code="04" title="AI Review & Fix" description="Context-grounded review using the real indexed codebase. Live model output requires a configured LLM provider; otherwise the API returns an explicit fallback." />
    {!projectId && <Panel title="No project selected"><p className="muted">Select a project first.</p></Panel>}
    <Panel title="Ask a review question" actions={<Button size="sm" variant="primary" onClick={()=>void run()} loading={busy} disabled={!projectId}>Run review</Button>}>
      <textarea className="input" style={{minHeight:100, width:'100%'}} value={question} onChange={e=>setQuestion(e.target.value)} />
      <p className="muted small" style={{marginTop:8}}>The API receives indexed files/snippets from the selected project. No fake findings are invented by the UI.</p>
      {err && <p className="muted" style={{color:'#c4513d'}}>{err}</p>}
    </Panel>
    {result && <Panel title="Result" actions={<Badge tone={result.mode==='llm'?'good':'warn'}>{result.mode || 'unknown'}</Badge>}>
      {result.warning && <div className="banner dim" style={{marginBottom:10}}><strong>Notice:</strong> {result.warning}</div>}
      <pre className="code-block" style={{whiteSpace:'pre-wrap'}}>{String(result.answer || JSON.stringify(result, null, 2))}</pre>
      {Array.isArray(result.context_files) && result.context_files.length>0 && <div className="muted small" style={{marginTop:10}}>Context files: {result.context_files.join(', ')}</div>}
      <div className="muted small" style={{marginTop:6}}>Simulated: {String(result.simulated ?? false)} ? Model: {String(result.model || 'n/a')}</div>
    </Panel>}
  </div>;
}

function Console() {
  const [view, setView] = useState<ViewKey>('overview');

  return (
    <Shell view={view} onNavigate={setView}>
      {view === 'overview' && <OverviewView />}
      {view === 'architecture' && <ArchitectureView />}
      {view === 'security' && <SecurityView />}
      {view === 'ai_review' && <AiReviewView />}
      {view === 'runtime' && <RuntimeView />}
      {view === 'history' && <HistoryView />}
      {view === 'integrations' && <IntegrationsView />}
      {view === 'projects' && <ProjectsView onNavigate={setView} />}
      {view === 'build' && <BuildView onNavigate={setView} />}
      {view === 'audit' && <AuditView />}
      {view === 'advanced' && <AdvancedView />}
    </Shell>
  );
}

export default function AppPage() {
  return (
    <WorkspaceProvider>
      <Console />
    </WorkspaceProvider>
  );
}
