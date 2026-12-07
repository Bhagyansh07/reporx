'use client';

import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useWorkspace } from '../lib/workspace';
import type { ImportRecord, ViewKey } from '../lib/types';
import {
  Badge,
  Button,
  Empty,
  Field,
  Panel,
  StatusDot,
  ViewHead,
  formatBytes,
  formatDate,
  formatTime,
  toneForStatus,
} from './ui';

const TEMPLATES = [
  { value: 'web-app', label: 'Web app' },
  { value: 'saas', label: 'SaaS' },
  { value: 'internal', label: 'Internal tool' },
  { value: 'ecommerce', label: 'E-commerce' },
  { value: 'clinic', label: 'Clinic / booking' },
  { value: 'hackathon', label: 'Hackathon demo' },
];

export default function ProjectsView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    mode,
    token,
    projects,
    activeProjectId,
    activeProject,
    spec,
    runs,
    busy,
    createProject,
    removeProject,
    selectProject,
    selectRun,
  } = useWorkspace();

  const [name, setName] = useState('');
  const [template, setTemplate] = useState('web-app');
  const [githubUrl, setGithubUrl] = useState('');
  const [githubRef, setGithubRef] = useState('');
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [intel, setIntel] = useState<any>(null);
  const [sbom, setSbom] = useState<any>(null);
  const [aiQuestion, setAiQuestion] = useState('What are the main security and architecture risks in this codebase?');
  const [aiAnswer, setAiAnswer] = useState<any>(null);
  const [busyIntel, setBusyIntel] = useState('');
  const push = (msg: string, _tone?: string) => { setImportError(_tone==='bad'?msg:null); console.log(msg); };
  const errMsg = (e:any) => (e?.message || String(e));
  const [importBusy, setImportBusy] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedFile = useRef<File | null>(null);
  const [fileName, setFileName] = useState<string>('');

  useEffect(() => {
    if (mode === 'loading' || !activeProjectId || !token) {
      setImports([]);
      return;
    }
    let cancelled = false;
    void api
      .imports(token, activeProjectId)
      .then((data: ImportRecord[]) => {
        if (!cancelled) setImports(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setImportError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, mode, token]);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return;
    await createProject(name, template);
    setName('');
  }

  async function refreshImports() {
    if (!activeProjectId || !token) return;
    const data = await api.imports(token, activeProjectId);
    setImports(data);
  }


  async function loadIntelligence(): Promise<void> {
    if (!activeProjectId) return;
    setBusyIntel('intel');
    try { const r = await api.getProjectIntelligence(token!, activeProjectId); setIntel(r); push('Intelligence loaded (static/heuristic).'); }
    catch(e){ push(errMsg(e),'bad'); } finally { setBusyIntel(''); }
  }
  async function loadSbom(): Promise<void> {
    if (!activeProjectId) return;
    setBusyIntel('sbom');
    try { const r = await api.getProjectSbom(token!, activeProjectId); setSbom(r); push('SBOM generated from manifests.'); }
    catch(e){ push(errMsg(e),'bad'); } finally { setBusyIntel(''); }
  }
  async function runAiReview(): Promise<void> {
    if (!activeProjectId) return;
    setBusyIntel('ai');
    try { const r = await api.aiReview(token!, activeProjectId, {question: aiQuestion, provider_mode: 'auto'}); setAiAnswer(r); push(r.simulated ? 'AI review returned (template/fallback, labeled simulated).' : 'AI review returned.'); }
    catch(e){ push(errMsg(e),'bad'); } finally { setBusyIntel(''); }
  }
  async function onGithubImport() {
    if (!activeProjectId || !token || githubUrl.trim().length < 8) return;
    setImportError(null);
    setImportBusy('github');
    try {
      await api.githubImport(token, activeProjectId, githubUrl.trim(), githubRef.trim() || undefined);
      setGithubUrl('');
      setGithubRef('');
      await refreshImports();
    } catch (err) {
      setImportError(errorMessage(err));
    } finally {
      setImportBusy(null);
    }
  }

  async function onZipImport() {
    const file = selectedFile.current;
    if (!activeProjectId || !token || !file) return;
    setImportError(null);
    setImportBusy('zip');
    try {
      await api.uploadImport(token, activeProjectId, file);
      selectedFile.current = null;
      setFileName('');
      if (fileInput.current) fileInput.current.value = '';
      await refreshImports();
    } catch (err) {
      setImportError(errorMessage(err));
    } finally {
      setImportBusy(null);
    }
  }

  return (
    <div className="view">
      <ViewHead
        code="Projects"
        title="Your projects"
        description="A project keeps your idea, plan, build reports, and imports in one place."
        aside={activeProject ? <Badge tone="accent">Current: {activeProject.name}</Badge> : <Badge tone="warn">No project selected</Badge>}
      />

      <Panel title="Create a new project">
        <form className="create-form" onSubmit={onCreate}>
          <Field label="Project name" htmlFor="project-name">
            <input
              id="project-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Clinic booking app"
              autoComplete="off"
            />
          </Field>
          <Field label="App type" htmlFor="project-template">
            <select id="project-template" className="input" value={template} onChange={(event) => setTemplate(event.target.value)}>
              {TEMPLATES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="create-action">
            <Button type="submit" variant="primary" loading={busy === 'project:create'} disabled={name.trim().length < 2}>
              Create project
            </Button>
          </div>
        </form>
        <p className="meta-line" style={{ marginTop: 10 }}>
          Tip: keep one project per app idea. You can make as many as you want.
        </p>
      </Panel>

      <div className="grid-two">
        <Panel title="All projects" actions={<Badge tone="neutral">{projects.length}</Badge>}>
          {projects.length === 0 ? (
            <Empty title="No projects yet">Create your first project above, then go to Build.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Updated</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => {
                    const active = project.id === activeProjectId;
                    return (
                      <tr
                        key={project.id}
                        className={active ? 'row-click selected' : 'row-click'}
                        onClick={() => void selectProject(project.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            void selectProject(project.id);
                          }
                        }}
                        tabIndex={0}
                      >
                        <td>
                          <div className="project-name">
                            <span className="project-icon" aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</span>
                            <div>
                              <div className="name">{project.name}</div>
                              <div className="cell-sub">{active ? 'Current project' : 'Click to open'}</div>
                            </div>
                          </div>
                        </td>
                        <td><span className="meta-line">{project.template}</span></td>
                        <td className="mono dim">{formatDate(project.created_at)}</td>
                        <td>
                          <div className="cell-actions">
                            <button
                              type="button"
                              className="table-action"
                              onClick={(event) => {
                                event.stopPropagation();
                                void selectProject(project.id).then(() => onNavigate('build'));
                              }}
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              className="table-action danger"
                              onClick={(event) => {
                                event.stopPropagation();
                                if (window.confirm(`Delete "${project.name}"?`)) void removeProject(project.id);
                              }}
                            >
                              Delete
                            </button>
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

        <Panel title="Current project" actions={activeProject ? <Badge tone="accent">selected</Badge> : undefined}>
          {!activeProject ? (
            <Empty title="No project selected">Select a project to see its plan and reports.</Empty>
          ) : (
            <div className="side-stack">
              <div className="spec-facts">
                <div><span>Name</span><strong>{activeProject.name}</strong></div>
                <div><span>Type</span><strong>{activeProject.template}</strong></div>
                <div><span>Created</span><strong>{formatDate(activeProject.created_at)}</strong></div>
                <div><span>Last updated</span><strong>{formatDate(activeProject.created_at)}</strong></div>
              </div>

              <div className="subpanel">
                <h3>Saved plan</h3>
                {!spec ? (
                  <p>No plan yet. Open this project in Build and generate one.</p>
                ) : (
                  <>
                    <p>{(spec.project_id || 'plan').slice(0, 8)} - v{spec.version}</p>
                    <div className="actions" style={{ marginTop: 10 }}>
                      <Button size="sm" variant="subtle" onClick={() => onNavigate('build')}>Open in Build</Button>
                    </div>
                  </>
                )}
              </div>

              <div className="subpanel">
                <h3>Recent builds</h3>
                {runs.length === 0 ? (
                  <p>No builds yet for this project.</p>
                ) : (
                  <div className="entity-list">
                    {runs.slice(0, 6).map((run) => (
                      <div className="entity-row" key={run.id}>
                        <div className="entity-main">
                          <StatusDot tone={toneForStatus(run.status)} />
                          <div>
                            <div className="entity-name">{run.status}</div>
                            <div className="entity-sub">{formatTime(run.started_at ?? run.finished_at)} - {run.id.slice(0, 10)}...</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="table-action"
                          onClick={() => {
                            void selectRun(run.id);
                            onNavigate('build');
                          }}
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

        <Panel title="Codebase intelligence / SBOM / AI review">
          <p className="muted small">Use the actions below after importing a repo. Results are evidence-based and labeled when simulated.</p>
          <div className="actions" style={{marginBottom:10}}>
            <button className="btn btn-secondary btn-sm" onClick={() => void loadIntelligence()} disabled={!activeProjectId || busyIntel==='intel'}>{busyIntel==='intel'?'Loading...':'Load intelligence'}</button>
            <button className="btn btn-subtle btn-sm" onClick={() => void loadSbom()} disabled={!activeProjectId || busyIntel==='sbom'}>{busyIntel==='sbom'?'Building...':'Generate SBOM'}</button>
            {activeProjectId && <a className="btn btn-subtle btn-sm" href={`${process.env.NEXT_PUBLIC_API_URL ?? ''}/api/projects/${activeProjectId}/sbom`} target="_blank" rel="noreferrer">Open SBOM JSON</a>}
          </div>
          {intel && <div className="muted-note" style={{marginBottom:10}}>
            <div><strong>Import:</strong> {intel.import_id || 'none'} ({intel.status}) ? <strong>Files:</strong> {intel.files} ? <strong>Languages:</strong> {(intel.languages||[]).join(', ') || 'unknown'}</div>
            <div><strong>Frameworks (heuristic):</strong> {(intel.frameworks||[]).map((f:any)=>f.name).join(', ') || 'none detected'}</div>
            <div><strong>Routes:</strong> {(intel.routes||[]).length} ? <strong>Models:</strong> {(intel.models||[]).length} ? <strong>Symbols:</strong> {(intel.symbols||[]).length}</div>
            <div><strong>Graph:</strong> {(intel.graph?.nodes||[]).length} nodes / {(intel.graph?.edges||[]).length} edges ({intel.graph?.mode})</div>
            {(intel.limitations||[]).slice(0,3).map((l:string)=><div key={l}>? {l}</div>)}
          </div>}
          {sbom && <p className="muted small">SBOM {sbom.format} {sbom.spec_version}: {sbom.component_count} components (manifest-based). {sbom.import_id ? `Import ${sbom.import_id}` : 'No import'}.</p>}
          <div style={{marginTop:12}}>
            <label className="field"><span className="field-label">Ask AI review (uses indexed context)</span><textarea className="textarea" rows={3} value={aiQuestion} onChange={(e)=>setAiQuestion(e.target.value)} /></label>
            <div className="actions" style={{marginTop:8}}><button className="btn btn-primary btn-sm" onClick={() => void runAiReview()} disabled={!activeProjectId || busyIntel==='ai' || !aiQuestion.trim()}>{busyIntel==='ai'?'Reviewing...':'Run AI review'}</button></div>
            {aiAnswer && <div className="muted-note" style={{marginTop:10, whiteSpace:'pre-wrap'}}><strong>{aiAnswer.simulated ? 'Simulated/fallback' : `Provider: ${aiAnswer.provider || 'unknown'}`}</strong>{aiAnswer.model ? ` (${aiAnswer.model})` : ''}{aiAnswer.context_files?.length ? ` ? Context: ${aiAnswer.context_files.join(', ')}` : ''}\n\n{aiAnswer.answer}</div>}
          </div>
        </Panel>
        </Panel>
      </div>

      <Panel title="Import code (optional)" actions={activeProject ? <Badge tone="neutral">{activeProject.name}</Badge> : <Badge tone="muted">select a project</Badge>}>
        <p className="panel-note">Optional. If you already have code, you can import it here. You can skip this and just use an idea in Build.</p>
        {!activeProject ? (
          <Empty title="Select a project first">Imports are saved inside a project.</Empty>
        ) : (
          <div className="side-stack">
            {importError && <div className="inline-error">{importError}</div>}

            <div className="import-grid">
              <div className="subpanel">
                <h3>Import from GitHub</h3>
                <p>Paste a public GitHub repo URL.</p>
                <div className="field" style={{ marginBottom: 10 }}>
                  <label className="field-label" htmlFor="gh-url">Repo URL</label>
                  <input
                    id="gh-url"
                    className="input"
                    value={githubUrl}
                    onChange={(event) => setGithubUrl(event.target.value)}
                    placeholder="https://github.com/owner/repo"
                    autoComplete="off"
                  />
                </div>
                <div className="field" style={{ marginBottom: 10 }}>
                  <label className="field-label" htmlFor="gh-ref">Branch or tag (optional)</label>
                  <input
                    id="gh-ref"
                    className="input"
                    value={githubRef}
                    onChange={(event) => setGithubRef(event.target.value)}
                    placeholder="main"
                    autoComplete="off"
                  />
                </div>
                <Button
                  variant="subtle"
                  onClick={() => void onGithubImport()}
                  loading={importBusy === 'github'}
                  disabled={githubUrl.trim().length < 8}
                >
                  Import repo
                </Button>
              </div>

              <div className="subpanel">
                <h3>Upload a ZIP</h3>
                <p>Upload a .zip file of your project.</p>
                <div className="upload-row">
                  <input
                    ref={fileInput}
                    className="hidden-file"
                    type="file"
                    accept=".zip,application/zip"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      selectedFile.current = file;
                      setFileName(file?.name ?? '');
                    }}
                  />
                  <Button variant="subtle" onClick={() => fileInput.current?.click()}>
                    Choose ZIP
                  </Button>
                  <span className="file-name">{fileName || 'No file chosen'}</span>
                </div>
                <div className="actions" style={{ marginTop: 10 }}>
                  <Button
                    variant="primary"
                    onClick={() => void onZipImport()}
                    loading={importBusy === 'zip'}
                    disabled={!fileName}
                  >
                    Upload ZIP
                  </Button>
                </div>
              </div>
            </div>

            <div className="subpanel">
              <h3>Imported files</h3>
              {imports.length === 0 ? (
                <p className="dim">No imports yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table compact">
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Files</th>
                        <th>When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {imports.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="cell-title">
                              <span className="name">{item.source === 'github' ? (item.source ?? 'GitHub repo') : (item.source ?? 'ZIP file')}</span>
                              <span className="cell-sub">{item.source}</span>
                            </div>
                          </td>
                          <td><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                          <td className="mono dim">{item.file_count} files / {formatBytes(item.total_bytes)}</td>
                          <td className="mono dim">{formatDate(item.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
