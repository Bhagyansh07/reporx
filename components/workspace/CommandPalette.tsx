'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Code2,
  FileCode2,
  FileText,
  FolderGit2,
  GitPullRequest,
  Home,
  Network,
  Plug,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../lib/workspace';
import type { ImportTreeEntry, ViewKey } from '../../lib/types';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sub: string;
  icon: typeof Home;
  onSelect: () => void;
}

function flattenTree(entries: ImportTreeEntry[], max = 140): string[] {
  const out: string[] = [];
  const walk = (nodes: ImportTreeEntry[]) => {
    for (const node of nodes) {
      if (out.length >= max) return;
      if (node.type === 'file') {
        out.push(node.path);
      } else if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(entries);
  return out;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: ViewKey) => void;
}) {
  const {
    intelligence,
    importTree,
    projects,
    selectProject,
    setSelectedNodeId,
    openCodeFile,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const navItems: PaletteItem[] = [
      { id: 'nav:projects', group: 'Workspace', label: 'Home / Import', sub: 'Import GitHub repository or ZIP archive', icon: Home, onSelect: () => onNavigate('projects') },
      { id: 'nav:architecture', group: 'Workspace', label: 'System Map', sub: 'Interactive visual architecture canvas', icon: Network, onSelect: () => onNavigate('architecture') },
      { id: 'nav:code_explorer', group: 'Workspace', label: 'Code Explorer', sub: 'Repository file tree and source viewer', icon: Code2, onSelect: () => onNavigate('code_explorer') },
      { id: 'nav:ai_review', group: 'Workspace', label: 'AI Insights', sub: 'Context-grounded engineering intelligence', icon: Bot, onSelect: () => onNavigate('ai_review') },
      { id: 'nav:security', group: 'Workspace', label: 'Security & Quality', sub: 'Findings, scanner status & policy rules', icon: ShieldAlert, onSelect: () => onNavigate('security') },
      { id: 'nav:merge_guard', group: 'Workspace', label: 'Merge Guard', sub: 'GitHub PR diff analysis & check runs', icon: GitPullRequest, onSelect: () => onNavigate('merge_guard') },
      { id: 'nav:repair_pack', group: 'Workspace', label: 'AI Repair Pack', sub: 'Guided fix plans & isolated patches', icon: Wrench, onSelect: () => onNavigate('repair_pack') },
      { id: 'nav:history', group: 'Workspace', label: 'Reports', sub: 'Architecture summary, SBOM & exports', icon: FileText, onSelect: () => onNavigate('history') },
      { id: 'nav:runtime', group: 'Secondary', label: 'Runtime Traces', sub: 'Ingested OpenTelemetry spans', icon: Activity, onSelect: () => onNavigate('runtime') },
      { id: 'nav:integrations', group: 'Secondary', label: 'Integrations', sub: 'GitHub, LLM & scanner configuration', icon: Plug, onSelect: () => onNavigate('integrations') },
    ];

    const nodeItems: PaletteItem[] = (intelligence?.graph?.nodes ?? [])
      .slice(0, 60)
      .map((node) => ({
        id: `node:${node.id}`,
        group: 'System Map Nodes',
        label: node.label,
        sub: `${node.kind}${node.file ? ` · ${node.file}` : ''}`,
        icon: Network,
        onSelect: () => {
          setSelectedNodeId(node.id);
          onNavigate('architecture');
        },
      }));

    const fileItems: PaletteItem[] = flattenTree(importTree, 80).map((path) => ({
      id: `file:${path}`,
      group: 'Source Files',
      label: path.split('/').pop() ?? path,
      sub: path,
      icon: FileCode2,
      onSelect: () => {
        openCodeFile(path, null);
        onNavigate('code_explorer');
      },
    }));

    const projectItems: PaletteItem[] = projects.map((project) => ({
      id: `proj:${project.id}`,
      group: 'Projects',
      label: project.name,
      sub: `Switch active project (${project.template ?? 'workspace'})`,
      icon: FolderGit2,
      onSelect: () => {
        void selectProject(project.id);
      },
    }));

    const all = [...navItems, ...nodeItems, ...fileItems, ...projectItems];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 14);
    return all
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [
    importTree,
    intelligence?.graph?.nodes,
    onNavigate,
    openCodeFile,
    projects,
    query,
    selectProject,
    setSelectedNodeId,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, items, onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-overlay)] shadow-[var(--shadow-overlay)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search views, nodes, files, or projects"
            placeholder="Jump to view, search nodes, files, or projects..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              No matching views, nodes, or files.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2 text-left transition ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                        {item.label}
                      </div>
                      <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {item.sub}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[4px] border border-[var(--border)] bg-[var(--surface-main)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-page)] px-4 py-2 font-mono text-[10.5px] text-[var(--text-muted)]">
          <span>↑↓ navigate · ↵ select · esc close</span>
          <span>Ctrl / Cmd + K</span>
        </div>
      </div>
    </div>
  );
}
