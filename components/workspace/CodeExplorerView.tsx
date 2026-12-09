'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  Folder,
  FolderGit2,
  FolderOpen,
  Network,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { ImportTreeEntry, ViewKey } from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import { CodeViewer, inferLanguageFromPath } from '../CodeViewer';
import { Badge, Button, CopyButton, Empty, formatBytes } from '../ui';

function firstFilePath(entries: ImportTreeEntry[]): string | null {
  for (const e of entries) {
    if (e.type === 'file') return e.path;
    if (e.children?.length) {
      const found = firstFilePath(e.children);
      if (found) return found;
    }
  }
  return null;
}

function filterTree(entries: ImportTreeEntry[], q: string): ImportTreeEntry[] {
  if (!q) return entries;
  const out: ImportTreeEntry[] = [];
  for (const entry of entries) {
    if (entry.type === 'file') {
      if (entry.path.toLowerCase().includes(q) || entry.name.toLowerCase().includes(q)) {
        out.push(entry);
      }
    } else if (entry.children?.length) {
      const children = filterTree(entry.children, q);
      if (children.length > 0 || entry.name.toLowerCase().includes(q)) {
        out.push({ ...entry, children });
      }
    }
  }
  return out;
}

function TreeBranch({
  entry,
  depth = 0,
  selectedPath,
  findingFiles,
  forceExpand,
  onSelect,
}: {
  entry: ImportTreeEntry;
  depth?: number;
  selectedPath: string | null;
  findingFiles: Set<string>;
  forceExpand: boolean;
  onSelect: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 2);
  const expanded = forceExpand || open;

  if (entry.type === 'dir') {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className="flex w-full items-center gap-1.5 rounded-[5px] py-1.5 pr-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
        >
          {expanded ? (
            <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          )}
          {expanded ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--cat-api)]" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          <span className="truncate font-mono text-[11.5px]">{entry.name}</span>
        </button>
        {expanded &&
          entry.children?.map((child) => (
            <TreeBranch
              key={child.path}
              entry={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              findingFiles={findingFiles}
              forceExpand={forceExpand}
              onSelect={onSelect}
            />
          ))}
      </div>
    );
  }

  const active = selectedPath === entry.path;
  const hasFinding = findingFiles.has(entry.path.replace(/\\/g, '/'));

  return (
    <button
      type="button"
      onClick={() => onSelect(entry.path)}
      style={{ paddingLeft: `${22 + depth * 12}px` }}
      className={`flex w-full items-center justify-between gap-2 rounded-[5px] py-1.5 pr-2 text-left font-mono text-[11.5px] transition ${
        active
          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
      }`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
        <span className="truncate">{entry.name}</span>
      </span>
      {hasFinding && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--bad)]"
          title="File has security finding"
        />
      )}
    </button>
  );
}

export function CodeExplorerView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    importTree,
    intelligence,
    findings,
    selectedFilePath,
    selectedFileLine,
    selectedFileImportId,
    openCodeFile,
    readFileContent,
    setSelectedNodeId,
  } = useWorkspace();

  const [treeSearch, setTreeSearch] = useState('');
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [fileState, setFileState] = useState<{
    loading: boolean;
    content: string | null;
    size?: number;
    truncated?: boolean;
    binary?: boolean;
    error: string | null;
  }>({ loading: false, content: null, error: null });

  const activePath = selectedFilePath ?? firstFilePath(importTree);

  useEffect(() => {
    if (!activePath) {
      setFileState({ loading: false, content: null, error: null });
      return;
    }
    let cancelled = false;
    setFileState({ loading: true, content: null, error: null });
    void readFileContent(activePath, selectedFileImportId)
      .then((res) => {
        if (cancelled) return;
        setFileState({
          loading: false,
          content: res.content,
          size: res.size,
          truncated: res.truncated,
          binary: res.binary,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFileState({
          loading: false,
          content: null,
          error: err instanceof Error ? err.message : 'Could not load source file.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [activePath, readFileContent, selectedFileImportId]);

  const findingFiles = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.file) set.add(f.file.replace(/\\/g, '/'));
    }
    return set;
  }, [findings]);

  const filteredTree = useMemo(
    () => filterTree(importTree, treeSearch.trim().toLowerCase()),
    [importTree, treeSearch],
  );

  const fileSymbols = useMemo(() => {
    if (!activePath || !intelligence) return [];
    const norm = activePath.replace(/\\/g, '/');
    return (intelligence.symbols ?? []).filter((s) => s.file?.replace(/\\/g, '/') === norm);
  }, [activePath, intelligence]);

  const fileRoutes = useMemo(() => {
    if (!activePath || !intelligence) return [];
    const norm = activePath.replace(/\\/g, '/');
    return (intelligence.routes ?? []).filter((r) => r.file?.replace(/\\/g, '/') === norm);
  }, [activePath, intelligence]);

  const fileModels = useMemo(() => {
    if (!activePath || !intelligence) return [];
    const norm = activePath.replace(/\\/g, '/');
    return (intelligence.models ?? []).filter((m) => m.file?.replace(/\\/g, '/') === norm);
  }, [activePath, intelligence]);

  const fileImportsOut = useMemo(() => {
    if (!activePath || !intelligence) return [];
    const norm = activePath.replace(/\\/g, '/');
    return (intelligence.imports ?? []).filter((i) => i.from?.replace(/\\/g, '/') === norm);
  }, [activePath, intelligence]);

  const fileImportsIn = useMemo(() => {
    if (!activePath || !intelligence) return [];
    const norm = activePath.replace(/\\/g, '/');
    return (intelligence.imports ?? []).filter(
      (i) => i.to?.replace(/\\/g, '/') === norm || norm.endsWith(i.to.replace(/^\.\//, '')),
    );
  }, [activePath, intelligence]);

  const fileFindings = useMemo(() => {
    if (!activePath) return [];
    const norm = activePath.replace(/\\/g, '/');
    return findings.filter((f) => f.file?.replace(/\\/g, '/') === norm);
  }, [activePath, findings]);

  const matchingGraphNode = useMemo(() => {
    if (!activePath || !intelligence) return null;
    const norm = activePath.replace(/\\/g, '/');
    return (
      (intelligence.graph?.nodes ?? []).find(
        (n) => (n.file || n.path || '').replace(/\\/g, '/') === norm,
      ) ?? null
    );
  }, [activePath, intelligence]);

  if (importTree.length === 0) {
    return (
      <div className="mx-auto max-w-3xl py-10">
        <Empty
          title="No imported source tree available"
          action={
            <Button variant="primary" onClick={() => onNavigate('projects')}>
              <FolderGit2 className="h-4 w-4" />
              <span>Import repository</span>
            </Button>
          }
        >
          Import a GitHub repository or ZIP archive to browse files, syntax-highlighted code, symbols, and incoming/outgoing references.
        </Empty>
      </div>
    );
  }

  const breadcrumbs = activePath ? activePath.split('/') : [];

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[var(--accent)]" />
            <h1 className="atlas-panel-title text-[clamp(21px,3vw,32px)] font-semibold text-[var(--text-primary)]">Code Explorer</h1>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Browse indexed source, symbols, and module references.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {fileFindings.length > 0 && (
            <Button size="sm" variant="subtle" onClick={() => onNavigate('security')}>
              <ShieldAlert className="h-3.5 w-3.5 text-[var(--bad)]" />
              <span>{fileFindings.length} security issue{fileFindings.length === 1 ? '' : 's'}</span>
            </Button>
          )}
          {matchingGraphNode && (
            <Button
              size="sm"
              variant="subtle"
              onClick={() => {
                setSelectedNodeId(matchingGraphNode.id);
                onNavigate('architecture');
              }}
            >
              <Network className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>View on System Map</span>
            </Button>
          )}
          <Button size="sm" variant="subtle" onClick={() => onNavigate('ai_review')}>
            <Bot className="h-3.5 w-3.5" />
            <span>Analyze in AI Insights</span>
          </Button>
        </div>
      </div>

      <div className="atlas-code-layout grid grid-cols-1 gap-3 lg:grid-cols-[minmax(150px,.28fr)_minmax(0,1fr)_minmax(168px,.32fr)]">
        {/* Folder Tree */}
        <section className="flex flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] lg:h-[calc(100vh-170px)]">
          <button
            type="button"
            className="atlas-code-toggle items-center justify-between px-3 py-3 text-sm"
            aria-expanded={mobileTreeOpen}
            aria-controls="atlas-code-file-tree"
            onClick={() => setMobileTreeOpen(!mobileTreeOpen)}
          >
            Browse files {mobileTreeOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          <div id="atlas-code-file-tree" className="atlas-code-tree-files flex flex-1 flex-col" data-open={mobileTreeOpen}>
          <div className="border-b border-[var(--border)] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                aria-label="Search source files"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder="Search files..."
                className="h-8 w-full rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {filteredTree.length === 0 ? (
              <p className="p-3 text-center text-xs text-[var(--text-muted)]">
                No files match &ldquo;{treeSearch}&rdquo;.
              </p>
            ) : (
              filteredTree.map((entry) => (
                <TreeBranch
                  key={entry.path}
                  entry={entry}
                  selectedPath={activePath}
                  findingFiles={findingFiles}
                  forceExpand={Boolean(treeSearch.trim())}
                  onSelect={(path) => { openCodeFile(path, null); setMobileTreeOpen(false); }}
                />
              ))
            )}
          </div>
          </div>
        </section>

        {/* Source Viewer */}
        <section className="atlas-code-source flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] lg:h-[calc(100vh-170px)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1 break-all font-mono text-xs text-[var(--text-secondary)]">
              {breadcrumbs.map((part, idx) => (
                <span key={`${part}-${idx}`} className="flex items-center gap-1">
                  {idx > 0 && <span className="text-[var(--text-muted)]">/</span>}
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-[var(--text-primary)]'
                        : ''
                    }
                  >
                    {part}
                  </span>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {activePath && <Badge tone="info">{inferLanguageFromPath(activePath)}</Badge>}
              {fileState.size !== undefined && (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {formatBytes(fileState.size)}
                </span>
              )}
              {activePath && <CopyButton value={activePath} label="Path" size="xs" />}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
            {fileState.loading ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                Loading file content...
              </div>
            ) : fileState.error ? (
              <div className="inline-error">{fileState.error}</div>
            ) : fileState.binary ? (
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                Binary file preview omitted.
              </div>
            ) : fileState.content !== null ? (
              <CodeViewer
                code={fileState.content}
                path={activePath}
                highlightLine={selectedFileLine}
                maxHeight="min(68dvh, 100%)"
                showHeader={false}
              />
            ) : (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                Select a file from the left tree.
              </div>
            )}
          </div>
        </section>

        {/* Context Inspector */}
        <aside aria-label="Source evidence" className="atlas-code-evidence flex flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] lg:h-[calc(100vh-170px)]">
          <div className="border-b border-[var(--border)] px-4 py-3">
            <h2 className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Source evidence
            </h2>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
            <div>
              <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Symbols ({fileSymbols.length})
              </div>
              {fileSymbols.length === 0 ? (
                <p className="text-[var(--text-muted)]">No indexed symbols.</p>
              ) : (
                <div className="space-y-1">
                  {fileSymbols.map((sym, idx) => (
                    <button
                      key={`${sym.name}-${idx}`}
                      type="button"
                      onClick={() => activePath && openCodeFile(activePath, sym.line ?? 1)}
                      className="flex w-full items-center justify-between rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-left hover:border-[var(--accent-border)]"
                    >
                      <span className="mono truncate font-medium text-[var(--text-primary)]">
                        {sym.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {sym.kind}
                        {sym.line ? ` :${sym.line}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(fileRoutes.length > 0 || fileModels.length > 0) && (
              <div>
                <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Routes &amp; Models
                </div>
                <div className="space-y-1.5">
                  {fileRoutes.map((r, i) => (
                    <div
                      key={`${r.path}-${i}`}
                      className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--cat-api)]"
                    >
                      {r.method} {r.path}
                    </div>
                  ))}
                  {fileModels.map((m, i) => (
                    <div
                      key={`${m.name}-${i}`}
                      className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--cat-data)]"
                    >
                      model {m.name}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Outgoing Imports ({fileImportsOut.length})
              </div>
              {fileImportsOut.length === 0 ? (
                <p className="text-[var(--text-muted)]">None recorded.</p>
              ) : (
                <div className="space-y-1">
                  {fileImportsOut.slice(0, 16).map((imp, idx) => (
                    <div
                      key={`${imp.to}-${idx}`}
                      className="truncate rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      → {imp.to}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Referenced By ({fileImportsIn.length})
              </div>
              {fileImportsIn.length === 0 ? (
                <p className="text-[var(--text-muted)]">None indexed.</p>
              ) : (
                <div className="space-y-1">
                  {fileImportsIn.slice(0, 12).map((imp, idx) => (
                    <button
                      key={`${imp.from}-${idx}`}
                      type="button"
                      onClick={() => openCodeFile(imp.from, null)}
                      className="block w-full truncate rounded-[5px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-left font-mono text-[11px] text-[var(--accent)] hover:border-[var(--accent-border)]"
                    >
                      ← {imp.from}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
