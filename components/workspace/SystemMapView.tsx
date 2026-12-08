'use client';

import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel as FlowPanel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Code2,
  Compass,
  FolderGit2,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Network,
  Search,
  X,
} from 'lucide-react';
import {
  LAYER_META,
  buildFlowElements,
  classifyNodeLayer,
  type SystemEdgePayload,
  type SystemNodePayload,
} from '../../lib/graph-mapper';
import type {
  IntelligenceGraphEdge,
  IntelligenceGraphNode,
  NodeLayerCategory,
  ViewKey,
} from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import { CodeViewer } from '../CodeViewer';
import { Badge, Button, CopyButton, Empty } from '../ui';
import { SystemEdge } from './SystemEdge';
import { SystemNode } from './SystemNode';

const NODE_TYPES = { systemNode: SystemNode };
const EDGE_TYPES = { systemEdge: SystemEdge };
const ALL_LAYERS: NodeLayerCategory[] = ['frontend', 'api', 'backend', 'data', 'external'];

function SystemMapCanvas({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    intelligence,
    findings,
    selectedNodeId,
    setSelectedNodeId,
    openCodeFile,
    readFileContent,
    activeProject,
  } = useWorkspace();

  const { fitView } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);

  const [direction, setDirection] = useState<'LR' | 'TB'>('LR');
  const [activeLayers, setActiveLayers] = useState<Set<NodeLayerCategory>>(
    () => new Set(ALL_LAYERS),
  );
  const [collapsedLayers, setCollapsedLayers] = useState<Set<NodeLayerCategory>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [showMinimap, setShowMinimap] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [snippet, setSnippet] = useState<{
    loading: boolean;
    content: string | null;
    error: string | null;
  }>({ loading: false, content: null, error: null });

  const [selectedEdge, setSelectedEdge] = useState<IntelligenceGraphEdge | null>(null);
  const selectedEdgeId = selectedEdge
    ? `edge:${selectedEdge.from}->${selectedEdge.to}:${selectedEdge.kind}`
    : null;

  // Group large layers initially when repository has >36 nodes
  useEffect(() => {
    const count = intelligence?.graph?.nodes?.length ?? 0;
    if (count > 36) {
      setCollapsedLayers(new Set(['backend', 'external']));
    } else {
      setCollapsedLayers(new Set());
    }
  }, [intelligence?.project_id, intelligence?.import_id, intelligence?.graph?.nodes?.length]);

  const toggleClusterLayer = useCallback((layer: NodeLayerCategory) => {
    setCollapsedLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  }, []);

  const toggleLayerFilter = (layer: NodeLayerCategory) => {
    setActiveLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) {
        if (next.size > 1) next.delete(layer);
      } else {
        next.add(layer);
      }
      return next;
    });
  };

  const selectNode = useCallback(
    (nodeId: string | null, pushHistory = true) => {
      setSelectedNodeId(nodeId);
      setSelectedEdge(null);
      if (nodeId && pushHistory) {
        setHistory((prev) => {
          const sliced = prev.slice(0, historyIdx + 1);
          if (sliced[sliced.length - 1] === nodeId) return sliced;
          const next = [...sliced, nodeId];
          setHistoryIdx(next.length - 1);
          return next;
        });
      }
    },
    [historyIdx, setSelectedNodeId],
  );

  const goBackHistory = () => {
    if (historyIdx <= 0) return;
    const prevId = history[historyIdx - 1];
    setHistoryIdx(historyIdx - 1);
    selectNode(prevId, false);
  };

  const goForwardHistory = () => {
    if (historyIdx >= history.length - 1) return;
    const nextId = history[historyIdx + 1];
    setHistoryIdx(historyIdx + 1);
    selectNode(nextId, false);
  };

  const { nodes, edges, rawById } = useMemo(() => {
    if (!intelligence) {
      return {
        nodes: [] as Node<SystemNodePayload>[],
        edges: [] as Edge<SystemEdgePayload>[],
        rawById: new Map<string, IntelligenceGraphNode>(),
      };
    }
    return buildFlowElements({
      intelligence,
      findings,
      direction,
      activeLayers,
      collapsedLayers,
      searchQuery,
      selectedNodeId,
      selectedEdgeId,
      onToggleCluster: toggleClusterLayer,
    });
  }, [
    activeLayers,
    collapsedLayers,
    direction,
    findings,
    intelligence,
    searchQuery,
    selectedEdgeId,
    selectedNodeId,
    toggleClusterLayer,
  ]);

  useEffect(() => {
    if (nodes.length === 0) return;
    const id = window.setTimeout(() => {
      void fitView({ padding: 0.18, duration: 240 });
    }, 60);
    return () => window.clearTimeout(id);
  }, [direction, collapsedLayers, activeLayers, fitView, nodes.length]);

  const selectedRaw = selectedNodeId ? rawById.get(selectedNodeId) ?? null : null;
  const selectedFile = selectedRaw?.file || selectedRaw?.path || null;

  useEffect(() => {
    if (!selectedFile) {
      setSnippet({ loading: false, content: null, error: null });
      return;
    }
    let cancelled = false;
    setSnippet({ loading: true, content: null, error: null });
    void readFileContent(selectedFile)
      .then((res) => {
        if (cancelled) return;
        const lines = (res.content || '').split('\n');
        const targetLine = selectedRaw?.line ?? 1;
        const start = Math.max(0, targetLine - 10);
        const excerpt = lines.slice(start, start + 26).join('\n');
        setSnippet({ loading: false, content: excerpt, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSnippet({
          loading: false,
          content: null,
          error: err instanceof Error ? err.message : 'Unable to read source excerpt.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [readFileContent, selectedFile, selectedRaw?.line]);

  const incomingEdges = useMemo(() => {
    if (!selectedRaw || !intelligence) return [];
    return (intelligence.graph?.edges ?? []).filter((e) => e.to === selectedRaw.id);
  }, [intelligence, selectedRaw]);

  const outgoingEdges = useMemo(() => {
    if (!selectedRaw || !intelligence) return [];
    return (intelligence.graph?.edges ?? []).filter((e) => e.from === selectedRaw.id);
  }, [intelligence, selectedRaw]);

  const relatedFindings = useMemo(() => {
    if (!selectedFile) return [];
    const norm = selectedFile.replace(/\\/g, '/');
    return findings.filter((f) => f.file?.replace(/\\/g, '/') === norm);
  }, [findings, selectedFile]);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => null);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => null);
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (selectedNodeId || selectedEdge)) {
        selectNode(null, false);
        setSelectedEdge(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectNode, selectedEdge, selectedNodeId]);

  if (!intelligence || (intelligence.graph?.nodes?.length ?? 0) === 0) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <Empty
          title="No imported repository mapped yet"
          action={
            <Button variant="primary" onClick={() => onNavigate('projects')}>
              <FolderGit2 className="h-4 w-4" />
              <span>Import repository</span>
            </Button>
          }
        >
          System Map renders real extracted architecture nodes and relationships from your imported codebase. Import a GitHub repository or ZIP archive from Home / Import to begin.
        </Empty>
      </div>
    );
  }

  const selectedLayer = selectedRaw ? classifyNodeLayer(selectedRaw) : 'backend';
  const selectedLayerMeta = LAYER_META[selectedLayer];

  return (
    <div
      ref={containerRef}
      className="relative flex h-[calc(100vh-56px)] w-full overflow-hidden bg-[var(--bg-page)]"
    >
      <div className="reporx-flow relative flex-1 min-w-0">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={() => {}}
          onEdgesChange={() => {}}
          onNodeClick={(_, node) => selectNode(node.id)}
          onEdgeClick={(_, edge) => {
            setSelectedNodeId(null);
            const rawEdge = (intelligence.graph?.edges ?? []).find(
              (re) => `edge:${re.from}->${re.to}:${re.kind}` === edge.id,
            );
            setSelectedEdge(
              rawEdge ?? {
                from: edge.source,
                to: edge.target,
                kind: String(edge.data?.kind ?? 'depends-on'),
                evidence: edge.data?.evidence ? String(edge.data.evidence) : undefined,
                confidence: edge.data?.confidence ? String(edge.data.confidence) : undefined,
                inferred: Boolean(edge.data?.inferred),
              },
            );
          }}
          onPaneClick={() => {
            selectNode(null, false);
            setSelectedEdge(null);
          }}
          fitView
          minZoom={0.2}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="var(--grid-dot)"
          />
          <Controls showInteractive={false} />
          {showMinimap && (
            <MiniMap
              nodeColor={(n) => {
                const layer = (n.data as SystemNodePayload | undefined)?.layer ?? 'backend';
                return LAYER_META[layer].color;
              }}
              pannable
              zoomable
            />
          )}

          {/* Floating Canvas Toolbar */}
          <FlowPanel position="top-left" className="!m-3 flex max-w-[calc(100vw-24px)] flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-overlay)] px-3 py-1.5 shadow-[var(--shadow-overlay)] backdrop-blur-md">
              <div className="flex items-center gap-2 pr-1">
                <Network className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {activeProject?.name ?? 'System Map'}
                </span>
              </div>

              <span className="h-4 w-[1px] bg-[var(--border)]" />

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search nodes..."
                  className="h-7 w-36 rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] pl-7 pr-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none sm:w-44"
                />
              </div>

              <div className="hidden items-center gap-1 md:flex">
                {ALL_LAYERS.map((layer) => {
                  const meta = LAYER_META[layer];
                  const active = activeLayers.has(layer);
                  return (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => toggleLayerFilter(layer)}
                      className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-muted)] opacity-50 hover:opacity-100'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>

              <span className="hidden h-4 w-[1px] bg-[var(--border)] md:block" />

              <button
                type="button"
                onClick={() => {
                  if (collapsedLayers.size > 0) {
                    setCollapsedLayers(new Set());
                  } else {
                    setCollapsedLayers(new Set(['backend', 'external']));
                  }
                }}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[5px] border px-2.5 text-[11px] font-medium transition ${
                  collapsedLayers.size > 0
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{collapsedLayers.size > 0 ? 'Expand all' : 'Group layers'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDirection((prev) => (prev === 'LR' ? 'TB' : 'LR'))}
                className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>{direction === 'LR' ? 'L→R' : 'T→B'}</span>
              </button>

              <button
                type="button"
                onClick={() => void fitView({ padding: 0.18, duration: 240 })}
                className="inline-flex h-7 items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>Fit</span>
              </button>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={goBackHistory}
                  disabled={historyIdx <= 0}
                  title="Previous node"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={goForwardHistory}
                  disabled={historyIdx >= history.length - 1}
                  title="Next node"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowMinimap((prev) => !prev)}
                className={`hidden h-7 items-center rounded-[5px] border px-2 text-[11px] sm:inline-flex ${
                  showMinimap
                    ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)]'
                }`}
              >
                Minimap
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title="Toggle fullscreen"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </FlowPanel>

          {/* Legend */}
          <FlowPanel position="bottom-left" className="!m-3 hidden sm:block">
            <div className="flex items-center gap-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-overlay)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)] backdrop-blur-md">
              <span className="font-mono text-[var(--text-primary)]">
                {nodes.length} nodes · {edges.length} edges
              </span>
              <span className="h-3 w-[1px] bg-[var(--border)]" />
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-[2px] w-4 bg-[var(--text-secondary)]" />
                <span>Static AST</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-[2px] w-4 border-t-2 border-dashed border-[var(--warn)]" />
                <span>Inferred</span>
              </span>
            </div>
          </FlowPanel>
        </ReactFlow>
      </div>

      {/* Right Inspection Drawer (Node or Edge) */}
      <AnimatePresence>
        {(selectedRaw || selectedEdge) && (
          <motion.aside
            initial={{ x: 28, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 28, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[390px] flex-col border-l border-[var(--border-strong)] bg-[var(--surface-main)] shadow-[var(--shadow-overlay)] lg:static"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              {selectedRaw ? (
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: selectedLayerMeta.color }}
                      />
                      {selectedLayerMeta.label} · {selectedRaw.kind}
                    </span>
                    {selectedRaw.inferred && <Badge tone="warn">inferred</Badge>}
                  </div>
                  <h2 className="mt-1.5 truncate font-mono text-sm font-semibold text-[var(--text-primary)]">
                    {selectedRaw.label}
                  </h2>
                </div>
              ) : selectedEdge ? (
                <div className="min-w-0">
                  <Badge tone={selectedEdge.inferred ? 'warn' : 'good'}>
                    {selectedEdge.inferred ? 'Inferred edge' : 'Static edge'}
                  </Badge>
                  <h2 className="mt-2 font-mono text-sm font-semibold text-[var(--text-primary)]">
                    {selectedEdge.kind}
                  </h2>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  selectNode(null, false);
                  setSelectedEdge(null);
                }}
                aria-label="Close inspector"
                className="rounded-[5px] p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {selectedEdge && !selectedRaw && (
                <div className="space-y-4">
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
                    <div className="font-mono text-[10.5px] text-[var(--text-muted)]">Source</div>
                    <button
                      type="button"
                      onClick={() => selectNode(selectedEdge.from)}
                      className="mt-1 font-mono font-medium text-[var(--accent)] hover:underline"
                    >
                      {rawById.get(selectedEdge.from)?.label ?? selectedEdge.from}
                    </button>
                    <div className="mt-3 font-mono text-[10.5px] text-[var(--text-muted)]">Target</div>
                    <button
                      type="button"
                      onClick={() => selectNode(selectedEdge.to)}
                      className="mt-1 font-mono font-medium text-[var(--text-primary)] hover:underline"
                    >
                      {rawById.get(selectedEdge.to)?.label ?? selectedEdge.to}
                    </button>
                  </div>

                  <div className="spec-facts">
                    <div>
                      <span>Evidence</span>
                      <strong className="mono">{selectedEdge.evidence ?? 'static-graph'}</strong>
                    </div>
                    <div>
                      <span>Confidence</span>
                      <strong className="mono">{selectedEdge.confidence ?? 'medium'}</strong>
                    </div>
                    <div>
                      <span>Resolution</span>
                      <strong className="mono">
                        {selectedEdge.inferred ? 'Heuristic' : 'Statically resolved'}
                      </strong>
                    </div>
                    {selectedEdge.line && (
                      <div>
                        <span>Source line</span>
                        <strong className="mono">:{selectedEdge.line}</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedRaw && (
                <>
                  {selectedRaw.description && (
                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {selectedRaw.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {selectedFile && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          openCodeFile(selectedFile, selectedRaw.line ?? null);
                          onNavigate('code_explorer');
                        }}
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        <span>Open in Code Explorer</span>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={() => onNavigate('ai_review')}
                    >
                      <Bot className="h-3.5 w-3.5" />
                      <span>Explain with AI</span>
                    </Button>
                    {selectedRaw.kind === 'layer-group' && (
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() => toggleClusterLayer(selectedLayer)}
                      >
                        Expand layer modules
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
                    {selectedFile && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-muted)]">File</span>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="mono truncate text-[var(--text-primary)]">
                            {selectedFile}
                            {selectedRaw.line ? `:${selectedRaw.line}` : ''}
                          </span>
                          <CopyButton value={selectedFile} label="" size="xs" />
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Evidence</span>
                      <span className="mono text-[var(--text-primary)]">
                        {selectedRaw.evidence ?? 'static-index'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Confidence</span>
                      <Badge
                        tone={
                          selectedRaw.confidence === 'high'
                            ? 'good'
                            : selectedRaw.confidence === 'low'
                              ? 'warn'
                              : 'info'
                        }
                      >
                        {selectedRaw.confidence ?? 'medium'}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Verification</span>
                      <span className="mono text-[var(--text-primary)]">
                        {selectedRaw.inferred ? 'Inferred' : 'Static'}
                      </span>
                    </div>
                  </div>

                  {relatedFindings.length > 0 && (
                    <div className="rounded-[8px] border border-[rgba(215,127,116,0.35)] bg-[var(--bad-soft)] p-3.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--bad)]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>{relatedFindings.length} finding(s) on file</span>
                      </div>
                      <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-primary)]">
                        {relatedFindings.map((f) => (
                          <li key={f.id}>
                            <span className="mono font-semibold">{f.rule}</span>
                            {f.line ? ` (:${f.line})` : ''} — {f.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedFile && (
                    <div>
                      <div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Source Preview
                      </div>
                      {snippet.loading ? (
                        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs text-[var(--text-muted)]">
                          Loading source excerpt...
                        </div>
                      ) : snippet.content ? (
                        <CodeViewer
                          code={snippet.content}
                          path={selectedFile}
                          startLine={Math.max(1, (selectedRaw.line ?? 1) - 9)}
                          highlightLine={selectedRaw.line ?? null}
                          maxHeight="210px"
                        />
                      ) : (
                        <p className="text-xs text-[var(--text-muted)]">
                          {snippet.error ?? 'Source excerpt unavailable.'}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Incoming ({incomingEdges.length})
                      </div>
                      {incomingEdges.length === 0 ? (
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">None recorded.</p>
                      ) : (
                        <div className="mt-2 space-y-1.5">
                          {incomingEdges.slice(0, 12).map((e, i) => (
                            <button
                              key={`${e.from}-${i}`}
                              type="button"
                              onClick={() => selectNode(e.from)}
                              className="flex w-full items-center justify-between gap-2 rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-2.5 py-1.5 text-left text-xs hover:border-[var(--accent-border)]"
                            >
                              <span className="mono truncate text-[var(--text-primary)]">
                                ← {rawById.get(e.from)?.label ?? e.from}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                {e.kind}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                      <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Outgoing ({outgoingEdges.length})
                      </div>
                      {outgoingEdges.length === 0 ? (
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">None recorded.</p>
                      ) : (
                        <div className="mt-2 space-y-1.5">
                          {outgoingEdges.slice(0, 12).map((e, i) => (
                            <button
                              key={`${e.to}-${i}`}
                              type="button"
                              onClick={() => selectNode(e.to)}
                              className="flex w-full items-center justify-between gap-2 rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-2.5 py-1.5 text-left text-xs hover:border-[var(--accent-border)]"
                            >
                              <span className="mono truncate text-[var(--text-primary)]">
                                → {rawById.get(e.to)?.label ?? e.to}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                {e.kind}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SystemMapView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  return (
    <ReactFlowProvider>
      <SystemMapCanvas onNavigate={onNavigate} />
    </ReactFlowProvider>
  );
}
