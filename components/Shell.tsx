'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Command,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  GitPullRequest,
  Hammer,
  Home,
  LayoutDashboard,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { useWorkspace } from '../lib/workspace';
import type { ImportTreeEntry, ViewKey } from '../lib/types';
import { BrandMark } from './BrandMark';
import { Badge, Button, StatusDot } from './ui';
import { CommandPalette } from './workspace/CommandPalette';

const PRIMARY_NAV: Array<{
  key: ViewKey;
  label: string;
  hint: string;
  icon: typeof Home;
}> = [
  { key: 'projects', label: 'Home / Import', hint: 'Projects & repository import', icon: Home },
  { key: 'architecture', label: 'System Map', hint: 'Visual architecture graph', icon: Network },
  { key: 'code_explorer', label: 'Code Explorer', hint: 'File tree & source inspection', icon: Code2 },
  { key: 'ai_review', label: 'AI Insights', hint: 'Grounded codebase intelligence', icon: Bot },
  { key: 'security', label: 'Security & Quality', hint: 'Findings, scans & policy', icon: ShieldAlert },
  { key: 'merge_guard', label: 'Merge Guard', hint: 'PR diff analysis & check runs', icon: GitPullRequest },
  { key: 'repair_pack', label: 'AI Repair Pack', hint: 'Guided fixes & repair packages', icon: Wrench },
  { key: 'history', label: 'Reports', hint: 'Architecture summary & exports', icon: FileText },
];

const SECONDARY_NAV: Array<{
  key: ViewKey;
  label: string;
  icon: typeof Home;
}> = [
  { key: 'overview', label: 'Project Overview', icon: LayoutDashboard },
  { key: 'runtime', label: 'Runtime Traces', icon: Activity },
  { key: 'build', label: 'Build & Spec', icon: Hammer },
  { key: 'integrations', label: 'Integrations', icon: Plug },
  { key: 'advanced', label: 'Audit & Settings', icon: SlidersHorizontal },
];

function AuthGate() {
  const { meta, signInWithToken, bootstrap, busy, error } = useWorkspace();
  const [raw, setRaw] = useState('');
  const demoMode = meta?.demo_mode ?? true;

  return (
    <div
      data-surface="workspace"
      className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] p-6 text-[var(--text-primary)]"
    >
      <div className="w-full max-w-md rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-main)] p-7 shadow-[var(--shadow-panel)]">
        <BrandMark size={30} tone="dark" />
        <h1 className="mt-5 text-xl font-semibold text-[var(--text-primary)]">
          {demoMode ? 'Reconnect Workspace' : 'Sign in required'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {demoMode
            ? 'Demo mode is enabled, but the demo session could not be initialized.'
            : 'Demo mode is disabled for this deployment. Paste a valid access token to continue.'}
        </p>
        {error && (
          <div className="mt-4 rounded-[8px] border border-[rgba(215,127,116,0.35)] bg-[var(--bad-soft)] p-3 text-xs text-[var(--bad)]">
            {error}
          </div>
        )}
        {demoMode ? (
          <div className="mt-5">
            <Button variant="primary" onClick={() => void bootstrap()} loading={busy === 'auth'}>
              Open Demo Workspace
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            <label className="field-label" htmlFor="access-token">
              Access token
            </label>
            <textarea
              id="access-token"
              className="textarea"
              rows={4}
              value={raw}
              spellCheck={false}
              placeholder="Paste your Supabase access token"
              onChange={(event) => setRaw(event.target.value)}
            />
            <Button
              variant="primary"
              disabled={raw.trim().length < 20}
              loading={busy === 'auth'}
              onClick={() => void signInWithToken(raw)}
            >
              Continue
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function SidebarTreeNode({
  entry,
  depth = 0,
  selectedPath,
  onOpenFile,
}: {
  entry: ImportTreeEntry;
  depth?: number;
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  if (entry.type === 'dir') {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className="flex w-full items-center gap-1.5 rounded-[5px] py-1 pr-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
        >
          {open ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--cat-api)]" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          <span className="truncate font-mono text-[11.5px]">{entry.name}</span>
        </button>
        {open &&
          entry.children?.map((child) => (
            <SidebarTreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              onOpenFile={onOpenFile}
            />
          ))}
      </div>
    );
  }

  const active = selectedPath === entry.path;
  return (
    <button
      type="button"
      onClick={() => onOpenFile(entry.path)}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
      className={`flex w-full items-center gap-1.5 rounded-[5px] py-1 pr-2 text-left font-mono text-[11.5px] transition ${
        active
          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
      }`}
    >
      <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
      <span className="truncate">{entry.name}</span>
    </button>
  );
}

export default function Shell({
  view,
  onNavigate,
  children,
}: {
  view: ViewKey;
  onNavigate: (view: ViewKey) => void;
  children: ReactNode;
}) {
  const {
    status,
    mode,
    meta,
    health,
    user,
    projects,
    activeProject,
    activeProjectId,
    selectProject,
    imports,
    importTree,
    intelligence,
    selectedFilePath,
    openCodeFile,
    refreshAll,
    resetDemo,
    signOut,
    notice,
    dismissNotice,
    busy,
    bootstrap,
  } = useWorkspace();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (mode === 'auth') return <AuthGate />;

  const demo = Boolean(user?.demo || meta?.demo_mode);
  const currentView = [...PRIMARY_NAV, ...SECONDARY_NAV].find((item) => item.key === view);
  const currentImport = imports.find((item) => item.id === intelligence?.import_id) ?? imports[0];
  const isSecondaryActive = SECONDARY_NAV.some((item) => item.key === view);

  return (
    <div
      data-surface="workspace"
      className="atlas-workspace-shell flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]"
    >
      {/* Top Application Bar */}
      <header className="atlas-workspace-top sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-main)] px-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle workspace menu"
            aria-expanded={mobileMenuOpen}
            aria-controls={mobileMenuOpen ? "atlas-mobile-workspace-nav" : undefined}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-primary)] lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <BrandMark size={26} tone="dark" />

          <span className="hidden h-5 w-[1px] bg-[var(--border)] sm:block" />

          {/* Project Selector */}
          <div className="hidden items-center gap-2 sm:flex">
            <select
              aria-label="Active project"
              value={activeProjectId ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val) void selectProject(val);
              }}
              className="h-8 max-w-[220px] rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-border)] focus:outline-none"
            >
              {projects.length === 0 && <option value="">No projects</option>}
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id} className="bg-[var(--surface-main)]">
                  {proj.name}
                </option>
              ))}
            </select>

            {mode === 'offline' ? (
              <Badge tone="bad" title="Backend API unreachable">
                Offline
              </Badge>
            ) : status === 'loading' ? (
              <Badge tone="muted">Connecting</Badge>
            ) : (
              <Badge tone={health?.database === 'ok' ? 'good' : 'warn'}>
                {health?.database === 'ok' ? 'Backend connected' : 'Preview mode'}
              </Badge>
            )}
          </div>
          <span aria-hidden="true" className="hidden text-[var(--text-muted)] xl:inline">/</span>
          <span className="atlas-workspace-crumb hidden font-mono text-[11px] text-[var(--text-secondary)] xl:inline">
            {currentView?.label ?? 'Workspace'}
          </span>
        </div>

        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="hidden h-8 w-full max-w-xs items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] px-3 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] md:flex"
        >
          <span className="flex items-center gap-2 truncate">
            <Command className="h-3.5 w-3.5" />
            <span>Search views, nodes, and files</span>
          </span>
          <kbd className="rounded border border-[var(--border)] bg-[var(--surface-main)] px-1.5 py-0.5 font-mono text-[10px]">
            ⌘K
          </kbd>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost h-10 w-10 p-0 md:hidden"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search workspace"
          >
            <Search size={17} />
          </button>
          {importTree.length > 0 && view !== 'code_explorer' && (
            <button
              type="button"
              onClick={() => setExplorerOpen((prev) => !prev)}
              title="Toggle file tree panel"
              className={`hidden h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-xs font-medium transition xl:inline-flex ${
                explorerOpen
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {explorerOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
              <span>Files</span>
            </button>
          )}

          <Link
            href="/docs/"
            className="hidden h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Docs</span>
          </Link>

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={busy === 'refresh'}
            title="Refresh workspace state"
            aria-label="Refresh workspace"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy === 'refresh' ? 'animate-spin' : ''}`} />
          </button>

          {demo ? (
            <button
              type="button"
              onClick={resetDemo}
              className="hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
              title="Start a fresh demo session"
            >
              New session
            </button>
          ) : (
            <button
              type="button"
              onClick={signOut}
              className="hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      {/* Honest Offline Banner when FastAPI is unreachable */}
      {mode === 'offline' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(215,169,95,0.28)] bg-[var(--warn-soft)] px-4 py-2 text-xs text-[var(--text-primary)]">
          <div className="flex items-center gap-2">
            <StatusDot tone="warn" />
            <span>
              Backend API is unreachable. Start FastAPI on <code className="mono">http://localhost:8000</code> to import repositories, view System Map data, and run security scans.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="subtle" onClick={() => void bootstrap()}>
              Retry API
            </Button>
            <Link className="btn btn-ghost btn-sm" href="/docs/local-setup/">
              Setup guide
            </Link>
          </div>
        </div>
      )}

      {/* Workspace Body */}
      <div className="relative flex flex-1 min-h-0">
        {/* Left Navigation Rail */}
        <aside
          aria-label="Workspace sidebar"
          className={`atlas-workspace-rail hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-main)] transition-all duration-150 lg:flex ${
            railCollapsed ? 'w-[60px]' : 'w-[206px]'
          }`}
        >
          <div className="flex items-center justify-between px-3 pt-3 pb-1">
            {!railCollapsed && (
              <span className="px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--text-muted)]">
                Code Atlas
              </span>
            )}
            <button
              type="button"
              onClick={() => setRailCollapsed((prev) => !prev)}
              title={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="ml-auto rounded-[5px] p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
            >
              {railCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <nav className="flex flex-col gap-0.5 px-2.5 py-1.5" aria-label="Primary workspace navigation">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = view === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  title={railCollapsed ? `${item.label} — ${item.hint}` : item.hint}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.key)}
                  className={`group flex items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left transition ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                    }`}
                    strokeWidth={1.75}
                  />
                  {!railCollapsed && (
                    <span className="truncate text-[13px] font-medium">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Secondary Operational Capabilities */}
          <div className="mt-2 border-t border-[var(--border)] px-2.5 pt-3">
            {!railCollapsed && (
              <button
                type="button"
                onClick={() => setSecondaryOpen((prev) => !prev)}
                aria-expanded={secondaryOpen || isSecondaryActive}
                className="flex w-full items-center justify-between rounded-[5px] px-2 py-1 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                <span>Operations</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    secondaryOpen || isSecondaryActive ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}

            {(secondaryOpen || isSecondaryActive || railCollapsed) && (
              <nav className="mt-1 flex flex-col gap-0.5" aria-label="Operational navigation">
                {SECONDARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      title={item.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => onNavigate(item.key)}
                      className={`flex items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-left text-[12.5px] transition ${
                        active
                          ? 'bg-[var(--surface-elevated)] font-medium text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      {!railCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {!railCollapsed && (
            <div className="atlas-project-meta mt-auto border-t border-[var(--border)] p-3">
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] p-3">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--text-primary)]">
                  <span className="truncate">
                    {activeProject?.name ?? 'No project selected'}
                  </span>
                  <StatusDot tone={intelligence?.graph?.nodes?.length ? 'good' : 'muted'} />
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-[var(--text-muted)]">
                  {intelligence && intelligence.files > 0
                    ? `${intelligence.files} files · ${intelligence.graph?.nodes?.length ?? 0} nodes`
                    : 'Awaiting repository import'}
                </div>
                {currentImport && (
                  <div className="mt-2 border-t border-[var(--border)] pt-2 font-mono text-[10px] text-[var(--text-muted)]">
                    <div className="truncate" title={currentImport.source ?? currentImport.kind}>
                      {currentImport.source ?? currentImport.kind}
                    </div>
                    <div className={currentImport.status === 'quarantined' ? 'text-[var(--warn)]' : undefined}>
                      {currentImport.status} · {currentImport.id.slice(0, 8)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-14 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <nav
              id="atlas-mobile-workspace-nav"
              aria-label="Mobile workspace navigation"
              className="h-full w-72 overflow-y-auto border-r border-[var(--border)] bg-[var(--surface-main)] p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {activeProject?.name ?? 'Code Atlas'}
              </div>
              <label className="field-label mb-1 block" htmlFor="atlas-mobile-project">Active project</label>
              <select
                id="atlas-mobile-project"
                value={activeProjectId ?? ''}
                onChange={(event) => { if (event.target.value) void selectProject(event.target.value); }}
                className="input mb-3"
              >
                {!projects.length && <option value="">No projects</option>}
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
              <div className="space-y-0.5">
                {PRIMARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        onNavigate(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-left text-sm ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 mb-2 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Operations
              </div>
              <div className="space-y-0.5">
                {SECONDARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onNavigate(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-left text-sm ${
                        active
                          ? 'bg-[var(--surface-elevated)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
        )}

        {/* Collapsible Project File Sidebar */}
        {explorerOpen && importTree.length > 0 && view !== 'code_explorer' && (
          <aside aria-label="Imported file tree" className="hidden w-[248px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-subtle)] xl:flex">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2.5">
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Imported Tree
              </span>
              <button
                type="button"
                onClick={() => setExplorerOpen(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)]"
                aria-label="Close file explorer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {importTree.map((entry) => (
                <SidebarTreeNode
                  key={entry.path}
                  entry={entry}
                  selectedPath={selectedFilePath}
                  onOpenFile={(path) => {
                    openCodeFile(path, null);
                    onNavigate('code_explorer');
                  }}
                />
              ))}
            </div>
          </aside>
        )}

        {/* Main Workspace */}
        <main
          className={`atlas-workspace-main min-w-0 flex-1 overflow-y-auto ${
            view === 'architecture' ? 'overflow-hidden p-0' : 'px-4 py-6 sm:px-7 sm:py-7'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Toast Notification */}
      {notice && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100%-32px)] sm:max-w-md items-center gap-3 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-overlay)] px-4 py-3 text-xs text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
        >
          <StatusDot tone={notice.kind === 'ok' ? 'good' : notice.kind === 'err' ? 'bad' : 'warn'} />
          <span className="flex-1 leading-relaxed">{notice.text}</span>
          <button
            type="button"
            onClick={dismissNotice}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
