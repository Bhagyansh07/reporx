'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileArchive,
  FolderGit2,
  GitBranch,
  GitCompareArrows,
  GitFork,
  Network,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../lib/api';
import { useWorkspace } from '../lib/workspace';
import type { ImportDiff, ViewKey } from '../lib/types';
import { Badge, Button, formatBytes, formatDate, toneForStatus } from './ui';
import { AnalysisProgressView } from './workspace/AnalysisProgressView';

export default function ProjectsView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    status,
    token,
    projects,
    activeProjectId,
    activeProject,
    imports,
    intelligence,
    analysisState,
    busy,
    createProject,
    removeProject,
    selectProject,
    importGithubRepo,
    uploadZipArchive,
    dismissAnalysis,
    openCodeFile,
  } = useWorkspace();

  const [method, setMethod] = useState<'github' | 'zip'>('github');
  const [githubUrl, setGithubUrl] = useState('');
  const [githubRef, setGithubRef] = useState('');
  const [githubErr, setGithubErr] = useState<string | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [zipErr, setZipErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [diffBaseId, setDiffBaseId] = useState('');
  const [diffHeadId, setDiffHeadId] = useState('');
  const [diffResult, setDiffResult] = useState<ImportDiff | null>(null);
  const [diffBusy, setDiffBusy] = useState(false);
  const [diffErr, setDiffErr] = useState<string | null>(null);
  const autoOpenedRef = useRef<string | null>(null);

  useEffect(() => {
    setDiffResult(null);
    setDiffErr(null);
    if (imports.length >= 2) {
      setDiffHeadId(imports[0].id);
      setDiffBaseId(imports[1].id);
    } else {
      setDiffHeadId('');
      setDiffBaseId('');
    }
  }, [activeProjectId, imports]);

  const handleCompareImports = async () => {
    if (!token || !activeProjectId) return;
    setDiffBusy(true);
    setDiffErr(null);
    try {
      const res = await api.diffImports(
        token,
        activeProjectId,
        diffBaseId || undefined,
        diffHeadId || undefined,
      );
      setDiffResult(res);
    } catch (e: unknown) {
      setDiffErr(e instanceof Error ? e.message : 'Failed to diff snapshots.');
    } finally {
      setDiffBusy(false);
    }
  };

  useEffect(() => {
    if (!analysisState?.active || !analysisState.completed || analysisState.error || analysisState.quarantined) return;
    const nodeCount = intelligence?.graph?.nodes?.length ?? 0;
    if (nodeCount <= 0) return;
    const key = `${analysisState.sourceLabel}:${nodeCount}:${analysisState.fileCount}`;
    if (autoOpenedRef.current === key) return;
    autoOpenedRef.current = key;
    const id = window.setTimeout(() => {
      dismissAnalysis();
      onNavigate('architecture');
    }, 900);
    return () => window.clearTimeout(id);
  }, [analysisState, dismissAnalysis, intelligence?.graph?.nodes?.length, onNavigate]);

  if (analysisState?.active) {
    return (
      <AnalysisProgressView
        state={analysisState}
        hasGraph={(intelligence?.graph?.nodes?.length ?? 0) > 0}
        onOpenMap={() => {
          dismissAnalysis();
          onNavigate('architecture');
        }}
        onDismiss={dismissAnalysis}
      />
    );
  }

  const normalizeGithubUrl = (value: string): string => {
    let raw = value.trim();
    if (!raw) return '';
    if (/^(?:www\.|m\.)?github\.com\//i.test(raw)) {
      raw = `https://${raw}`;
    }
    try {
      const parsed = new URL(raw);
      if (/^(?:www\.|m\.)?github\.com$/i.test(parsed.hostname)) {
        parsed.hostname = 'github.com';
        parsed.protocol = 'https:';
        parsed.search = '';
        parsed.hash = '';
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Leave invalid strings as-is for validation feedback.
    }
    return raw;
  };

  const validateGithubUrl = (value: string): string | null => {
    const normalized = normalizeGithubUrl(value);
    if (!normalized) return 'Enter a public GitHub repository URL.';
    if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/.test(normalized)) {
      return 'Use a valid GitHub repository URL like https://github.com/owner/repo';
    }
    return null;
  };

  const handleGithubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy === 'import:github') return;
    const normalizedUrl = normalizeGithubUrl(githubUrl);
    const err = validateGithubUrl(normalizedUrl);
    if (err) {
      setGithubErr(err);
      return;
    }
    setGithubErr(null);
    const ok = await importGithubRepo(normalizedUrl, githubRef);
    if (ok) {
      setGithubUrl('');
      setGithubRef('');
    }
  };

  const handleFilePick = (file: File | null) => {
    setZipErr(null);
    if (!file) {
      setPickedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setZipErr('Only .zip archives are supported.');
      setPickedFile(null);
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setZipErr('Archive exceeds the 25 MB limit.');
      setPickedFile(null);
      return;
    }
    setPickedFile(file);
  };

  const handleZipSubmit = async () => {
    if (!pickedFile) {
      setZipErr('Choose a .zip archive first.');
      return;
    }
    setZipErr(null);
    const ok = await uploadZipArchive(pickedFile);
    if (ok) {
      setPickedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newProjectName.trim().length < 2) return;
    await createProject(newProjectName.trim(), 'web-app');
    setNewProjectName('');
    setShowNewProject(false);
  };

  return (
    <div className="atlas-intake mx-auto max-w-[1160px] space-y-7">
      <section className="atlas-intake-cover" aria-labelledby="intake-title">
        <div>
          <h1 id="intake-title">Import a repository.</h1>
          <p>Start with a public GitHub URL or a ZIP archive. RepoRx indexes the source and maps its architecture.</p>
        </div>
        {intelligence?.graph?.nodes?.length ? (
          <Button variant="subtle" onClick={() => onNavigate('architecture')}>
            <Network className="h-4 w-4" />
            <span>Open System Map</span>
          </Button>
        ) : null}
      </section>

      <nav aria-label="Workspace workflow guide" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          { n: '01', label: 'Import Repo', view: 'projects' as ViewKey, ready: true },
          { n: '02', label: 'System Map', view: 'architecture' as ViewKey, ready: Boolean(intelligence?.graph?.nodes?.length) },
          { n: '03', label: 'Code Explorer', view: 'code_explorer' as ViewKey, ready: imports.length > 0 },
          { n: '04', label: 'AI Insights', view: 'ai_review' as ViewKey, ready: Boolean(activeProjectId) },
          { n: '05', label: 'Security & Report', view: 'security' as ViewKey, ready: Boolean(activeProjectId) },
        ].map((step) => (
          <button
            key={step.n}
            type="button"
            onClick={() => onNavigate(step.view)}
            className="flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] px-3 py-2 text-left text-xs transition hover:border-[var(--accent-border)] hover:bg-[var(--surface-elevated)]"
          >
            <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)]">{step.n}</span>
            <span className="truncate font-medium text-[var(--text-primary)]">{step.label}</span>
          </button>
        ))}
      </nav>

      <div className="atlas-intake-columns">
        <section className="atlas-import-methods" aria-label="Repository source">
          <div className="atlas-import-switch" role="group" aria-label="Import method">
            <button type="button" aria-pressed={method === 'github'} onClick={() => setMethod('github')}><GitFork size={15} /> GitHub</button>
            <button type="button" aria-pressed={method === 'zip'} onClick={() => setMethod('zip')}><FileArchive size={15} /> ZIP archive</button>
          </div>

          {method === 'github' ? (
            <form onSubmit={(event) => void handleGithubSubmit(event)} className="atlas-import-card">
              <div>
                <label className="field-label" htmlFor="import-gh-url">Repository URL</label>
                <input id="import-gh-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input mt-1.5 font-mono"
                  value={githubUrl} onChange={(event) => { setGithubUrl(event.target.value); if (githubErr) setGithubErr(null); }}
                  placeholder="https://github.com/owner/repository" autoComplete="off" />
              </div>
              <div>
                <label className="field-label" htmlFor="import-gh-ref">
                  Branch or tag <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                </label>
                <div className="relative mt-1.5">
                  <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input id="import-gh-ref" className="input pl-9 font-mono" value={githubRef}
                    onChange={(event) => setGithubRef(event.target.value)} placeholder="Default branch" autoComplete="off" />
                </div>
              </div>
              {githubErr && <p className="inline-error" role="alert">{githubErr}</p>}
              <div className="atlas-import-actions">
                <Button type="submit" variant="primary" disabled={status === 'loading' || busy === 'import:github' || !githubUrl.trim()} loading={busy === 'import:github'}>
                  <span>Import &amp; Analyze</span><ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          ) : (
            <div className="atlas-import-card">
              <div className="atlas-drop-area" data-active={dragOver}
                onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(event) => { event.preventDefault(); setDragOver(false); handleFilePick(event.dataTransfer.files?.[0] ?? null); }}
              >
                <input ref={fileInputRef} type="file" accept=".zip,application/zip" className="hidden"
                  onChange={(event) => handleFilePick(event.target.files?.[0] ?? null)} />
                {pickedFile ? <CheckCircle2 size={20} className="text-[var(--good)]" /> : <UploadCloud size={20} />}
                <div className="min-w-0">
                  <div className="break-all font-medium">{pickedFile?.name ?? 'Drop a project archive here'}</div>
                  <p className="text-xs text-[var(--text-muted)]">{pickedFile ? `${formatBytes(pickedFile.size)} · Ready to upload` : 'ZIP archive up to 25 MB or 2,500 files.'}</p>
                </div>
                <Button size="sm" variant="subtle" onClick={() => fileInputRef.current?.click()}>
                  {pickedFile ? 'Choose another file' : 'Browse ZIP files'}
                </Button>
              </div>
              {zipErr && <p className="inline-error" role="alert">{zipErr}</p>}
              <div className="atlas-import-actions">
                <Button variant="primary" disabled={status === 'loading' || busy === 'import:zip' || !pickedFile} loading={busy === 'import:zip'} onClick={() => void handleZipSubmit()}>
                  <span>Upload &amp; Analyze</span><ArrowRight className="h-4 w-4" />
                </Button>
                <p className="text-xs text-[var(--text-muted)]">Potential secrets are scanned and redacted before storage.</p>
              </div>
            </div>
          )}
        </section>

      {/* Projects & Imports */}
      <div className="atlas-intake-history grid min-w-0 grid-cols-1 gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] py-3.5">
            <div className="flex items-center gap-2.5">
              <FolderGit2 className="h-4 w-4 text-[var(--text-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Projects
              </h2>
              {projects.length > 0 && <Badge tone="neutral">{projects.length}</Badge>}
            </div>
            <Button
              size="sm"
              variant="subtle"
              onClick={() => setShowNewProject((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New project</span>
            </Button>
          </div>

          {showNewProject && (
            <form
              onSubmit={(e) => void handleCreateProject(e)}
              className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-page)] px-5 py-3"
            >
              <input
                className="input flex-1 min-w-[150px]"
                aria-label="Project name"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name (e.g. payments-api)"
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={busy === 'project:create'}
                disabled={newProjectName.trim().length < 2}
              >
                Create
              </Button>
            </form>
          )}

          <div className="py-4">
            {projects.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">Imported repositories will appear here.</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  return (
                    <div
                      key={proj.id}
                      className={`flex items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 transition ${
                        isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-elevated)]'
                      }`}
                    >
                      <button type="button" onClick={() => void selectProject(proj.id)} className="min-w-0 text-left" aria-pressed={isActive}>
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {proj.name}
                          </span>
                          {isActive && <Badge tone="accent">active</Badge>}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-[var(--text-muted)]">
                          Created {formatDate(proj.created_at)}
                        </span>
                      </button>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={(e) => {
                            e.stopPropagation();
                            void selectProject(proj.id).then(() => onNavigate('architecture'));
                          }}
                        >
                          System Map
                        </Button>
                        <button
                          type="button"
                          title="Delete project"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Delete "${proj.name}"?`)) {
                              void removeProject(proj.id);
                            }
                          }}
                          className="rounded-[6px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bad-soft)] hover:text-[var(--bad)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {activeProject && (
          <div className="min-w-0 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Imports &middot; {activeProject.name}
            </h2>
            {imports.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                Import a GitHub repository or ZIP archive to index this project.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {imports.slice(0, 6).map((imp) => (
                  <div
                    key={imp.id}
                    className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                        {imp.source ?? imp.kind}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {imp.file_count} files · {formatBytes(imp.total_bytes)}
                        {imp.languages?.length ? ` · ${imp.languages.join(', ')}` : ''}
                      </div>
                      {(imp.status === 'quarantined' || imp.secret_findings > 0 || imp.taint_findings > 0) && (
                        <div className="mt-1 text-[11px] leading-relaxed text-[var(--warn)]">
                          Safety scan: {imp.status === 'quarantined' ? 'quarantined' : 'findings recorded'}
                          {imp.secret_findings > 0 ? ` · ${imp.secret_findings} secret finding(s) redacted` : ''}
                          {imp.taint_findings > 0 ? ` · ${imp.taint_findings} taint finding(s)` : ''}. No secret values are shown.
                        </div>
                      )}
                    </div>
                    <Badge tone={toneForStatus(imp.status)}>{imp.status}</Badge>
                  </div>
                ))}
              </div>
            )}

            {imports.length >= 2 && (
              <div className="mt-4 border-t border-[var(--border)] pt-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <GitCompareArrows className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Compare Snapshots</span>
                  </div>
                  <Button
                    size="sm"
                    variant="subtle"
                    loading={diffBusy}
                    onClick={() => void handleCompareImports()}
                  >
                    Diff Versions
                  </Button>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Base snapshot"
                    value={diffBaseId}
                    onChange={(e) => setDiffBaseId(e.target.value)}
                    className="input min-w-0 w-full !py-1.5 !px-2.5 text-[11.5px]"
                  >
                    {imports.map((imp) => (
                      <option key={imp.id} value={imp.id}>
                        Base: {imp.source ?? imp.kind} ({imp.file_count} files)
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Head snapshot"
                    value={diffHeadId}
                    onChange={(e) => setDiffHeadId(e.target.value)}
                    className="input min-w-0 w-full !py-1.5 !px-2.5 text-[11.5px]"
                  >
                    {imports.map((imp) => (
                      <option key={imp.id} value={imp.id}>
                        Head: {imp.source ?? imp.kind} ({imp.file_count} files)
                      </option>
                    ))}
                  </select>
                </div>
                {diffErr && <p className="inline-error mt-2">{diffErr}</p>}
                {diffResult && (
                  <div className="mt-2.5 space-y-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <Badge tone="good">+{diffResult.summary.added ?? 0} added</Badge>
                      <Badge tone="warn">~{diffResult.summary.modified ?? diffResult.summary.changed ?? 0} modified</Badge>
                      <Badge tone="bad">-{diffResult.summary.removed ?? 0} removed</Badge>
                      <span className="text-[var(--text-muted)]">
                        Δ {diffResult.bytes_delta >= 0 ? '+' : ''}
                        {diffResult.bytes_delta} B
                      </span>
                    </div>
                    {diffResult.files.length > 0 && (
                      <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
                        {diffResult.files.slice(0, 25).map((f) => (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => {
                              openCodeFile(f.path, 1);
                              onNavigate('code_explorer');
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left font-mono text-[11px] hover:bg-[var(--surface-main)]"
                          >
                            <span className="truncate text-[var(--text-primary)]">{f.path}</span>
                            <span className="shrink-0 text-[10px] uppercase text-[var(--accent-readable)]">
                              {f.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
