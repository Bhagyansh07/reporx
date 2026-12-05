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
  KeyValue,
  Meter,
  Panel,
  ViewHead,
  formatBytes,
  formatDate,
  formatMs,
  formatTime,
  toneForStatus,
} from './ui';

const TEMPLATES = ['web-app', 'clinic', 'saas', 'ecommerce', 'internal', 'hackathon'];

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
  const [importBusy, setImportBusy] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token || !activeProjectId || mode !== 'db') {
      setImports([]);
      return;
    }
    let cancelled = false;
    api
      .imports(token, activeProjectId)
      .then((items) => {
        if (!cancelled) setImports(items);
      })
      .catch(() => {
        if (!cancelled) setImports([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, mode, token]);

  const refreshImports = async () => {
    if (!token || !activeProjectId) return;
    try {
      setImports(await api.imports(token, activeProjectId));
    } catch (error) {
      setImportError(errorMessage(error));
    }
  };

  const submitGithub = async () => {
    if (!token || !activeProjectId || githubUrl.trim().length < 10) return;
    setImportBusy('github');
    setImportError(null);
    try {
      await api.githubImport(token, activeProjectId, githubUrl.trim(), githubRef.trim() || undefined);
      setGithubUrl('');
      setGithubRef('');
      await refreshImports();
    } catch (error) {
      setImportError(errorMessage(error));
    } finally {
      setImportBusy(null);
    }
  };

  const submitZip = async (file: File | null) => {
    if (!token || !activeProjectId || !file) return;
    setImportBusy('zip');
    setImportError(null);
    try {
      await api.uploadImport(token, activeProjectId, file);
      await refreshImports();
    } catch (error) {
      setImportError(errorMessage(error));
    } finally {
      setImportBusy(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const openRun = async (runId: string) => {
    await selectRun(runId);
    onNavigate('build');
  };

  return (
    <div className="view">
      <ViewHead
        code="02 / PROJECTS"
        title="Workspaces"
        description="Projects hold the spec, imported source, run history and the evidence chain. One tenant per demo browser."
        aside={
          <div className="head-badges">
            <Badge tone={mode === 'db' ? 'good' : 'warn'}>
              {mode === 'db' ? `${projects.length} project(s)` : 'preview'}
            </Badge>
          </div>
        }
      />

      {mode !== 'db' && (
        <div className="banner">
          Projects need Postgres. The preview analyzer and security policy still work without it.
        </div>
      )}

      <div className="projects-split">
        <Panel index="01" title="Projects" actions={<span className="panel-note mono">tenant scoped</span>}>
          <form
            className="create-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              void createProject(name.trim(), template).then((project) => {
                if (project) setName('');
              });
            }}
          >
            <Field label="New project" htmlFor="project-name">
              <input
                id="project-name"
                className="input"
                value={name}
                placeholder="Inventory control"
                maxLength={120}
                disabled={mode !== 'db'}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field label="Template" htmlFor="project-template">
              <select
                id="project-template"
                className="input select"
                value={template}
                disabled={mode !== 'db'}
                onChange={(event) => setTemplate(event.target.value)}
              >
                {TEMPLATES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              type="submit"
              variant="primary"
              disabled={mode !== 'db' || name.trim().length === 0}
              loading={busy === 'project'}
            >
              Create
            </Button>
          </form>

          <div className="table-wrap">
            {projects.length === 0 ? (
              <Empty title="No projects yet">
                Create one here, or generate a spec in the build console to auto-create it.
              </Empty>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Template</th>
                    <th>Created</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr
                      key={project.id}
                      className={project.id === activeProjectId ? 'selected' : undefined}
                      onClick={() => void selectProject(project.id)}
                    >
                      <td>
                        <strong>{project.name}</strong>
                        <div className="mono dim">{project.id.slice(0, 8)}</div>
                      </td>
                      <td>
                        <Badge tone="neutral">{project.template ?? 'none'}</Badge>
                      </td>
                      <td className="dim">{formatDate(project.created_at)}</td>
                      <td className="cell-actions">
                        <button
                          type="button"
                          className="mini-danger"
                          aria-label={`Delete ${project.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (window.confirm(`Delete "${project.name}"?`)) {
                              void removeProject(project.id);
                            }
                          }}
                        >
                          delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>

        <div className="stack">
          <Panel
            index="02"
            title="Selected project"
            actions={
              activeProject ? (
                <span className="panel-note mono">{activeProject.id.slice(0, 12)}</span>
              ) : null
            }
          >
            {!activeProject ? (
              <Empty title="Nothing selected">Pick a project from the list.</Empty>
            ) : (
              <>
                <h3 className="project-title">{activeProject.name}</h3>
                <KeyValue
                  columns={2}
                  items={[
                    { key: 'template', value: activeProject.template ?? 'none' },
                    { key: 'team size', value: activeProject.team_size ?? '—' },
                    { key: 'deadline', value: formatDate(activeProject.deadline) },
                    { key: 'created', value: formatDate(activeProject.created_at) },
                    {
                      key: 'spec',
                      value: spec ? `v${spec.version}` : 'not generated',
                      tone: spec ? 'good' : 'warn',
                    },
                    {
                      key: 'readiness',
                      value: spec ? `${spec.readiness}/100` : '—',
                      tone: spec && spec.readiness >= 70 ? 'good' : 'warn',
                    },
                  ]}
                />
                {spec && <Meter value={spec.readiness} tone={spec.readiness >= 70 ? 'good' : 'warn'} />}
                {spec?.open_questions.length ? (
                  <div className="open-questions">
                    <p className="kicker">Open questions</p>
                    <ul>
                      {spec.open_questions.map((question) => (
                        <li key={question.id}>{question.question}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </Panel>

          <Panel
            index="03"
            title="Run history"
            actions={<span className="panel-note mono">{runs.length} run(s)</span>}
          >
            {runs.length === 0 ? (
              <Empty title="No runs yet">
                Start a build from the console; the run list appears here newest first.
              </Empty>
            ) : (
              <div className="table-wrap">
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Run</th>
                      <th>Status</th>
                      <th>Proof</th>
                      <th>Started</th>
                      <th>Elapsed</th>
                      <th aria-label="Open" />
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td className="mono">{run.id.slice(0, 8)}</td>
                        <td>
                          <Badge tone={toneForStatus(run.status)}>{run.status}</Badge>
                        </td>
                        <td>{run.proof_score === null ? '—' : `${run.proof_score}/100`}</td>
                        <td className="dim">{formatTime(run.started_at)}</td>
                        <td className="mono dim">{formatMs(run.ms)}</td>
                        <td className="cell-actions">
                          <button type="button" className="mini" onClick={() => void openRun(run.id)}>
                            open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel
            index="04"
            title="Source imports"
            actions={<span className="panel-note mono">read-only</span>}
          >
            {!activeProject ? (
              <Empty title="Select a project first" />
            ) : (
              <>
                <div className="import-grid">
                  <Field
                    label="GitHub repository"
                    hint="Public repository URL. The import is read-only and never executes repository text."
                  >
                    <input
                      className="input"
                      value={githubUrl}
                      placeholder="https://github.com/owner/repo"
                      onChange={(event) => setGithubUrl(event.target.value)}
                    />
                  </Field>
                  <Field label="Ref" hint="Branch, tag or commit. Empty means default branch.">
                    <input
                      className="input"
                      value={githubRef}
                      placeholder="main"
                      onChange={(event) => setGithubRef(event.target.value)}
                    />
                  </Field>
                  <Button
                    variant="primary"
                    disabled={githubUrl.trim().length < 10}
                    loading={importBusy === 'github'}
                    onClick={() => void submitGithub()}
                  >
                    Import GitHub
                  </Button>
                  <Button
                    loading={importBusy === 'zip'}
                    onClick={() => fileInput.current?.click()}
                  >
                    Upload ZIP
                  </Button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".zip,application/zip"
                    className="hidden-file"
                    onChange={(event) => void submitZip(event.target.files?.[0] ?? null)}
                  />
                </div>
                {importError && <p className="inline-error">{importError}</p>}

                {imports.length === 0 ? (
                  <p className="dim">No imports for this project yet.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table compact">
                      <thead>
                        <tr>
                          <th>Source</th>
                          <th>Kind</th>
                          <th>Files</th>
                          <th>Size</th>
                          <th>Secrets</th>
                          <th>Status</th>
                          <th>Imported</th>
                        </tr>
                      </thead>
                      <tbody>
                        {imports.map((record) => (
                          <tr key={record.id}>
                            <td className="mono">{record.source ?? record.id.slice(0, 8)}</td>
                            <td>
                              <Badge tone="neutral">{record.kind}</Badge>
                            </td>
                            <td>{record.file_count}</td>
                            <td className="mono dim">{formatBytes(record.total_bytes)}</td>
                            <td>
                              <Badge tone={record.secret_findings > 0 ? 'bad' : 'good'}>
                                {record.secret_findings}
                              </Badge>
                            </td>
                            <td>
                              <Badge tone={toneForStatus(record.status)}>{record.status}</Badge>
                            </td>
                            <td className="dim">{formatDate(record.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
