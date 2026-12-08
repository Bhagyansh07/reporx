'use client';

import { useState } from 'react';
import {
  Braces,
  Database,
  FileCode2,
  Globe,
  Search,
  Server,
  Webhook,
} from 'lucide-react';

interface PreviewNode {
  id: string;
  label: string;
  kind: string;
  layer: 'frontend' | 'api' | 'backend' | 'data' | 'external';
  file: string;
  line: number;
  x: number;
  y: number;
  evidence: string;
  inferred?: boolean;
  snippet: string[];
}

const PREVIEW_NODES: PreviewNode[] = [
  {
    id: 'ui-import',
    label: 'ImportDropzone.tsx',
    kind: 'Frontend',
    layer: 'frontend',
    file: 'components/ProjectsView.tsx',
    line: 84,
    x: 12,
    y: 28,
    evidence: 'js-import',
    snippet: [
      'const res = await api.githubImport(token, projectId, url, ref);',
      'await loadProjectIntelligenceBundle(token, projectId);',
    ],
  },
  {
    id: 'ui-map',
    label: 'SystemMapCanvas.tsx',
    kind: 'Frontend',
    layer: 'frontend',
    file: 'components/workspace/SystemMapView.tsx',
    line: 42,
    x: 12,
    y: 72,
    evidence: 'js-import',
    snippet: [
      'const intel = await api.getProjectIntelligence(token, projectId);',
      'return buildFlowElements({ intelligence: intel, direction: "LR" });',
    ],
  },
  {
    id: 'api-intel',
    label: 'GET /projects/:id/intelligence',
    kind: 'API Route',
    layer: 'api',
    file: 'backend/app/api/routes/projects.py',
    line: 113,
    x: 38,
    y: 48,
    evidence: 'fastapi-route',
    snippet: [
      '@router.get("/projects/{project_id}/intelligence")',
      'async def project_intel(project_id: UUID, session: DbSession):',
      '    return await project_intelligence(session, project_id=project_id)',
    ],
  },
  {
    id: 'svc-intel',
    label: 'project_intelligence()',
    kind: 'Backend Service',
    layer: 'backend',
    file: 'backend/app/services/intelligence.py',
    line: 685,
    x: 64,
    y: 28,
    evidence: 'python-ast',
    snippet: [
      'frameworks = _detect_frameworks(manifests, paths)',
      'routes = _detect_routes(paths, root)',
      'graph = _build_graph(paths, imports, routes, models, ...)',
    ],
  },
  {
    id: 'db-import',
    label: 'ProjectImport',
    kind: 'Data Model',
    layer: 'data',
    file: 'backend/app/models/work.py',
    line: 44,
    x: 64,
    y: 72,
    evidence: 'model-class',
    snippet: [
      'class ProjectImport(Base):',
      '    __tablename__ = "project_imports"',
      '    languages: Mapped[list[str]]',
      '    status: Mapped[str]',
    ],
  },
  {
    id: 'ext-github',
    label: 'GitHub REST API',
    kind: 'External',
    layer: 'external',
    file: 'backend/app/services/github_integration.py',
    line: 66,
    x: 88,
    y: 48,
    evidence: 'outbound-http',
    inferred: true,
    snippet: [
      'async def fetch_pr(repo_url: str, pr_number: int):',
      '    pr = await get_json(client, f"/repos/{owner}/{repo}/pulls/{pr_number}")',
    ],
  },
];

const PREVIEW_EDGES = [
  { id: 'e1', from: 'ui-import', to: 'api-intel', label: 'POST /imports', inferred: false },
  { id: 'e2', from: 'ui-map', to: 'api-intel', label: 'GET /intelligence', inferred: false },
  { id: 'e3', from: 'api-intel', to: 'svc-intel', label: 'calls', inferred: false },
  { id: 'e4', from: 'svc-intel', to: 'db-import', label: 'reads', inferred: false },
  { id: 'e5', from: 'svc-intel', to: 'ext-github', label: 'fetches repo', inferred: true },
];

const CATEGORY_COLOR: Record<PreviewNode['layer'], { color: string; label: string; icon: typeof Globe }> = {
  frontend: { color: '#8DB79A', label: 'Frontend', icon: Globe },
  api: { color: '#D7A95F', label: 'API', icon: Server },
  backend: { color: '#C98575', label: 'Backend', icon: Braces },
  data: { color: '#A6A5BD', label: 'Data', icon: Database },
  external: { color: '#78ABA7', label: 'External', icon: Webhook },
};

export function HeroCanvas() {
  const [selectedId, setSelectedId] = useState<string>('svc-intel');
  const [layerFilter, setLayerFilter] = useState<PreviewNode['layer'] | 'all'>('all');
  const [search, setSearch] = useState('');

  const selected = PREVIEW_NODES.find((n) => n.id === selectedId) ?? PREVIEW_NODES[0];
  const q = search.trim().toLowerCase();

  return (
    <div
      data-surface="workspace"
      className="overflow-hidden rounded-[14px] border border-[#2A3226] bg-[#10130F] text-[#F1F2E9] shadow-[0_24px_60px_rgba(23,26,22,0.16)]"
    >
      {/* Top Workspace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(230,237,218,0.10)] bg-[#171B15] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2E362A]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#2E362A]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#2E362A]" />
          </div>
          <span className="h-3.5 w-[1px] bg-[rgba(230,237,218,0.12)]" />
          <span className="font-mono text-[11.5px] text-[#A5AB9B]">
            workspace / system-map
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#7B8374]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter preview nodes..."
              aria-label="Filter preview nodes"
              className="h-7 w-40 rounded-[6px] border border-[rgba(230,237,218,0.12)] bg-[#10130F] pl-7 pr-2 font-mono text-[11px] text-[#F1F2E9] placeholder:text-[#7B8374] focus:border-[#C6E96A] focus:outline-none"
            />
          </div>
          <span className="rounded-[5px] border border-[rgba(230,237,218,0.12)] bg-[#1E241B] px-2 py-0.5 font-mono text-[10.5px] text-[#A5AB9B]">
            Illustrative preview
          </span>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(230,237,218,0.08)] bg-[#141812] px-4 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'frontend', 'api', 'backend', 'data', 'external'] as const).map((cat) => {
            const active = layerFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setLayerFilter(cat)}
                className={`rounded-[5px] border px-2 py-0.5 font-mono text-[10.5px] capitalize transition ${
                  active
                    ? 'border-[rgba(198,233,106,0.4)] bg-[rgba(198,233,106,0.12)] text-[#C6E96A]'
                    : 'border-transparent text-[#7B8374] hover:text-[#F1F2E9]'
                }`}
              >
                {cat === 'all' ? 'All layers' : CATEGORY_COLOR[cat].label}
              </button>
            );
          })}
        </div>
        <span className="hidden font-mono text-[10.5px] text-[#7B8374] md:inline">
          Solid = static AST · Dashed = inferred
        </span>
      </div>

      {/* Split: Interactive Map + Source Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_0.95fr]">
        <div className="reporx-dot-grid relative min-h-[340px] overflow-hidden bg-[#10130F] p-4 sm:min-h-[380px]">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {PREVIEW_EDGES.map((edge) => {
              const src = PREVIEW_NODES.find((n) => n.id === edge.from);
              const dst = PREVIEW_NODES.find((n) => n.id === edge.to);
              if (!src || !dst) return null;
              const isSelected = edge.from === selected.id || edge.to === selected.id;
              const dx = (dst.x - src.x) * 0.5;
              const d = `M ${src.x} ${src.y} C ${src.x + dx} ${src.y}, ${dst.x - dx} ${dst.y}, ${dst.x} ${dst.y}`;
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={isSelected ? '#C6E96A' : 'rgba(230, 237, 218, 0.22)'}
                  strokeWidth={isSelected ? 0.52 : 0.32}
                  strokeDasharray={edge.inferred ? '1.6 1.4' : undefined}
                />
              );
            })}
          </svg>

          {PREVIEW_NODES.map((node) => {
            const cat = CATEGORY_COLOR[node.layer];
            const Icon = cat.icon;
            const isSelected = node.id === selected.id;
            const visibleByFilter = layerFilter === 'all' || layerFilter === node.layer;
            const visibleBySearch =
              !q ||
              node.label.toLowerCase().includes(q) ||
              node.file.toLowerCase().includes(q);
            const dimmed = !visibleByFilter || !visibleBySearch;

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                style={{
                  left: `${node.x}%`,
                  top: `${node.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute z-10 w-[144px] sm:w-[162px] rounded-[8px] border p-2.5 text-left transition duration-150 ${
                  isSelected
                    ? 'border-[#C6E96A] bg-[#1E241B] shadow-[0_0_0_1px_#C6E96A,0_10px_24px_rgba(0,0,0,0.45)]'
                    : 'border-[rgba(230,237,218,0.14)] bg-[#171B15] hover:border-[rgba(230,237,218,0.28)]'
                } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-wider text-[#A5AB9B]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.label}
                  </span>
                  <Icon className="h-3 w-3 text-[#7B8374]" strokeWidth={1.75} />
                </div>
                <div className="mt-1.5 truncate font-mono text-[11px] font-medium text-[#F1F2E9]">
                  {node.label}
                </div>
                <div className="mt-0.5 truncate font-mono text-[9.5px] text-[#7B8374]">
                  {node.file}
                </div>
              </button>
            );
          })}

          {/* Minimap */}
          <div
            className="pointer-events-none absolute bottom-3 right-3 hidden rounded-[6px] border border-[rgba(230,237,218,0.12)] bg-[#171B15]/90 p-2 sm:block"
            aria-hidden="true"
          >
            <div className="mb-1 flex items-center justify-between gap-4 font-mono text-[9px] text-[#7B8374]">
              <span>MINIMAP</span>
              <span>LR</span>
            </div>
            <div className="relative h-9 w-24 rounded-[4px] border border-[rgba(230,237,218,0.08)] bg-[#10130F]">
              {PREVIEW_NODES.map((n) => (
                <span
                  key={n.id}
                  style={{ left: `${n.x}%`, top: `${n.y}%` }}
                  className={`absolute h-1.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] ${
                    n.id === selected.id ? 'bg-[#C6E96A]' : 'bg-[#7B8374]/50'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Source-level Inspection Drawer */}
        <div className="flex flex-col justify-between border-t border-[rgba(230,237,218,0.10)] bg-[#171B15] p-4 lg:border-l lg:border-t-0">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[#C6E96A]">
                <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Node Inspector
              </span>
              <span className="rounded-[5px] border border-[rgba(230,237,218,0.12)] bg-[#1E241B] px-2 py-0.5 font-mono text-[10px] text-[#A5AB9B]">
                {selected.evidence}
              </span>
            </div>

            <div className="mt-3">
              <div className="font-mono text-sm font-semibold text-[#F1F2E9]">
                {selected.label}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#7B8374]">
                {selected.file}:{selected.line}
              </div>
            </div>

            <div className="mt-3.5 rounded-[8px] border border-[rgba(230,237,218,0.10)] bg-[#0C0E0B] p-3">
              <pre className="m-0 overflow-x-auto font-mono text-[11px] leading-[1.6] text-[#F1F2E9]">
                {selected.snippet.map((line, i) => (
                  <div key={line} className="flex gap-3">
                    <span className="select-none text-[#7B8374]">{selected.line + i}</span>
                    <span>{line}</span>
                  </div>
                ))}
              </pre>
            </div>
          </div>

          <div className="mt-4 border-t border-[rgba(230,237,218,0.08)] pt-3">
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#7B8374]">
              Connected Nodes
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PREVIEW_EDGES.filter((e) => e.from === selected.id || e.to === selected.id).map(
                (edge) => {
                  const peerId = edge.from === selected.id ? edge.to : edge.from;
                  const peer = PREVIEW_NODES.find((n) => n.id === peerId);
                  return (
                    <button
                      key={edge.id}
                      type="button"
                      onClick={() => peer && setSelectedId(peer.id)}
                      className="rounded-[5px] border border-[rgba(230,237,218,0.12)] bg-[#1E241B] px-2 py-1 font-mono text-[10.5px] text-[#A5AB9B] transition hover:border-[#C6E96A] hover:text-[#F1F2E9]"
                    >
                      {edge.from === selected.id ? '→' : '←'} {peer?.label}
                    </button>
                  );
                },
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
