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
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Code2,
  Compass,
  FolderGit2,
  GitFork,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Network,
  Pause,
  Play,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  Square,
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
const NO_GROUPING = new Set<NodeLayerCategory>();
const MAX_NEIGHBORS = 16;
const MAP_PADDING = { x: '7%', top: '76px', bottom: '52px' } as const;
const MOBILE_MAP_PADDING = { x: '8%', top: '96px', bottom: '34px' } as const;

function SystemMapCanvas({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    intelligence,
    findings,
    selectedNodeId,
    setSelectedNodeId,
    openCodeFile,
    readFileContent,
    activeProject,
    imports,
  } = useWorkspace();

  const { fitView } = useReactFlow();
  const reducedMotion = useReducedMotion();
  const movementDuration = reducedMotion ? 0 : 220;
  const searchRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [direction, setDirection] = useState<'LR' | 'TB'>('LR');
  const [activeLayers, setActiveLayers] = useState<Set<NodeLayerCategory>>(
    () => new Set(ALL_LAYERS),
  );
  const importKey = intelligence?.import_id ?? intelligence?.project_id ?? '';
  const groupedDefaults = useMemo(() => {
    const counts = new Map<NodeLayerCategory, number>();
    for (const node of intelligence?.graph.nodes ?? []) {
      const layer = classifyNodeLayer(node);
      counts.set(layer, (counts.get(layer) ?? 0) + 1);
    }
    const threshold = (intelligence?.graph.nodes.length ?? 0) > 100 ? 4 : 12;
    return new Set(ALL_LAYERS.filter((layer) => (counts.get(layer) ?? 0) > threshold));
  }, [intelligence?.graph.nodes]);
  const [groupOverride, setGroupOverride] = useState<{ key: string; layers: Set<NodeLayerCategory> }>();
  const collapsedLayers = groupOverride?.key === importKey ? groupOverride.layers : groupedDefaults;
  const [scopeNodeId, setScopeNodeId] = useState<string | null>(
    selectedNodeId?.startsWith('cluster:') ? null : selectedNodeId,
  );
  const scope = useMemo(() => {
    if (!scopeNodeId || !intelligence?.graph.nodes.some((node) => node.id === scopeNodeId)) return null;
    const related = new Set([scopeNodeId]);
    const candidates = new Set<string>();
    for (const link of intelligence.graph.edges) {
      if (link.from === scopeNodeId) candidates.add(link.to);
      if (link.to === scopeNodeId) candidates.add(link.from);
    }
    for (const neighbor of candidates) {
      if (related.size > MAX_NEIGHBORS) break;
      related.add(neighbor);
    }
    return { nodes: related, total: candidates.size };
  }, [intelligence?.graph, scopeNodeId]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [walkthroughPlaying, setWalkthroughPlaying] = useState(false);
  const [walkthroughEntryId, setWalkthroughEntryId] = useState<string | null>(null);
  const [walkthroughStepIdx, setWalkthroughStepIdx] = useState(0);
  const [walkthroughSpeedMs, setWalkthroughSpeedMs] = useState<number>(1100);
  const [branchChoices, setBranchChoices] = useState<Record<string, string>>({});

  const [snippet, setSnippet] = useState<{
    loading: boolean;
    content: string | null;
    error: string | null;
  }>({ loading: false, content: null, error: null });

  const [edgeSelection, setEdgeSelection] = useState<{ id: string; raw: IntelligenceGraphEdge } | null>(null);
  const selectedEdge = edgeSelection?.raw ?? null;
  const selectedEdgeId = edgeSelection?.id ?? null;
  const inspectorOpen = Boolean(selectedNodeId || selectedEdgeId);
  const refit = useCallback(() => {
    const mobile = window.matchMedia('(max-width: 767px)').matches;
    void fitView({ padding: mobile ? MOBILE_MAP_PADDING : MAP_PADDING, duration: movementDuration });
  }, [fitView, movementDuration]);

  const toggleClusterLayer = useCallback((layer: NodeLayerCategory) => {
    setGroupOverride((override) => {
      const next = new Set(override?.key === importKey ? override.layers : groupedDefaults);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return { key: importKey, layers: next };
    });
  }, [groupedDefaults, importKey]);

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
      setEdgeSelection(null);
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

  const { nodes: layoutNodes, edges: layoutEdges, rawById } = useMemo(() => {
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
      collapsedLayers: scope ? NO_GROUPING : collapsedLayers,
      scope: scope?.nodes ?? null,
      onToggleCluster: toggleClusterLayer,
    });
  }, [
    activeLayers,
    collapsedLayers,
    direction,
    findings,
    intelligence,
    scope,
    toggleClusterLayer,
  ]);

  const search = searchQuery.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!search) return [];
    return (intelligence?.graph?.nodes ?? []).filter((node) =>
      [node.label, node.file, node.path, node.kind].some((part) => part?.toLowerCase().includes(search)),
    );
  }, [intelligence?.graph?.nodes, search]);

  const entryCandidates = useMemo(() => {
    if (layoutNodes.length === 0) return [] as Node<SystemNodePayload>[];
    const inDegree = new Map<string, number>();
    const outAdj = new Map<string, string[]>();
    for (const node of layoutNodes) {
      inDegree.set(node.id, 0);
      outAdj.set(node.id, []);
    }
    for (const edge of layoutEdges) {
      outAdj.get(edge.source)?.push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    }
    const reachDepth = (startId: string): number => {
      const seen = new Set<string>([startId]);
      let frontier = [startId];
      let hops = 0;
      while (frontier.length > 0 && hops < 12) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const target of outAdj.get(id) ?? []) {
            if (!seen.has(target)) {
              seen.add(target);
              next.push(target);
            }
          }
        }
        if (next.length === 0) break;
        hops += 1;
        frontier = next;
      }
      return hops;
    };
    const score = (node: Node<SystemNodePayload>): number => {
      const depth = reachDepth(node.id);
      const isRoot = (inDegree.get(node.id) ?? 0) === 0 ? 1 : 0;
      const tierBonus = node.data.layer === 'frontend' || node.data.layer === 'api' ? 0.5 : 0;
      return depth * 3 + isRoot + tierBonus;
    };
    return [...layoutNodes].sort((a, b) => {
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return a.data.raw.label.localeCompare(b.data.raw.label);
    });
  }, [layoutEdges, layoutNodes]);

  const activeEntryId =
    (walkthroughEntryId && layoutNodes.some((n) => n.id === walkthroughEntryId)
      ? walkthroughEntryId
      : entryCandidates[0]?.id) ?? null;

  const walkthroughSteps = useMemo(() => {
    if (!activeEntryId) return [] as Array<{ nodeId: string; incomingEdgeId: string | null; outgoingEdges: Edge<SystemEdgePayload>[] }>;
    const outBySource = new Map<string, Edge<SystemEdgePayload>[]>();
    for (const edge of layoutEdges) {
      const list = outBySource.get(edge.source) ?? [];
      list.push(edge);
      outBySource.set(edge.source, list);
    }
    const visited = new Set<string>();
    const steps: Array<{ nodeId: string; incomingEdgeId: string | null; outgoingEdges: Edge<SystemEdgePayload>[] }> = [];
    let currentId: string | null = activeEntryId;
    let incomingEdgeId: string | null = null;
    const maxSteps = Math.max(1, layoutNodes.length);

    while (currentId && !visited.has(currentId) && steps.length < maxSteps) {
      visited.add(currentId);
      const candidates: Edge<SystemEdgePayload>[] = outBySource.get(currentId) ?? [];
      const outgoing = candidates.filter((edge) => !visited.has(edge.target));
      steps.push({ nodeId: currentId, incomingEdgeId, outgoingEdges: outgoing });
      if (outgoing.length === 0) break;
      const chosenEdgeId = branchChoices[currentId];
      const nextEdge: Edge<SystemEdgePayload> = outgoing.find((e) => e.id === chosenEdgeId) ?? outgoing[0];
      currentId = nextEdge.target;
      incomingEdgeId = nextEdge.id;
    }
    return steps;
  }, [activeEntryId, branchChoices, layoutEdges, layoutNodes.length]);

  const safeStepIdx = Math.min(walkthroughStepIdx, Math.max(0, walkthroughSteps.length - 1));
  const currentStep = walkthroughOpen ? walkthroughSteps[safeStepIdx] ?? null : null;

  useEffect(() => {
    if (!walkthroughOpen || !walkthroughPlaying || walkthroughSteps.length === 0) return;
    if (safeStepIdx >= walkthroughSteps.length - 1) {
      setWalkthroughPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      setWalkthroughStepIdx((prev) => Math.min(prev + 1, walkthroughSteps.length - 1));
    }, walkthroughSpeedMs);
    return () => window.clearTimeout(id);
  }, [safeStepIdx, walkthroughOpen, walkthroughPlaying, walkthroughSpeedMs, walkthroughSteps.length]);

  useEffect(() => {
    if (!walkthroughOpen || !currentStep) return;
    setSelectedNodeId(currentStep.nodeId);
    setEdgeSelection(null);
    const activeLayoutNode = layoutNodes.find((n) => n.id === currentStep.nodeId);
    if (activeLayoutNode) {
      void fitView({
        nodes: [{ id: activeLayoutNode.id }],
        padding: 1.4,
        maxZoom: 1.15,
        duration: movementDuration,
      });
    }
  }, [currentStep, fitView, layoutNodes, movementDuration, setSelectedNodeId, walkthroughOpen]);

  const startWalkthrough = () => {
    if (layoutNodes.length === 0) return;
    if (collapsedLayers.size > 0 && (intelligence?.graph.nodes.length ?? 0) <= 60) {
      setGroupOverride({ key: importKey, layers: NO_GROUPING });
    }
    setWalkthroughStepIdx(0);
    setWalkthroughOpen(true);
    setWalkthroughPlaying(true);
  };

  const stopWalkthrough = () => {
    setWalkthroughPlaying(false);
    setWalkthroughOpen(false);
    setWalkthroughStepIdx(0);
    refit();
  };

  const { nodes, edges } = useMemo(() => {
    if (walkthroughOpen && walkthroughSteps.length > 0 && currentStep) {
      const stepIndexByNode = new Map<string, number>();
      walkthroughSteps.slice(0, safeStepIdx + 1).forEach((s, idx) => {
        stepIndexByNode.set(s.nodeId, idx + 1);
      });
      const visitedNodes = new Set(walkthroughSteps.slice(0, safeStepIdx).map((s) => s.nodeId));
      const visitedEdges = new Set(
        walkthroughSteps
          .slice(0, safeStepIdx)
          .map((s) => s.incomingEdgeId)
          .filter((id): id is string => Boolean(id)),
      );
      const activeEdgeId = currentStep.incomingEdgeId;
      const nextStep = walkthroughSteps[safeStepIdx + 1];
      const nextEdgeId = nextStep?.incomingEdgeId ?? null;
      const outgoingSet = new Set(currentStep.outgoingEdges.map((e) => e.id));
      const wEdges = layoutEdges.map((edge) => {
        if (!edge.data) return edge;
        const isCurrent = edge.id === activeEdgeId;
        const isNext = edge.id === nextEdgeId || (!nextEdgeId && outgoingSet.has(edge.id));
        const isPast = visitedEdges.has(edge.id);
        return {
          ...edge,
          markerEnd: (isCurrent || isPast || isNext) && typeof edge.markerEnd === 'object'
            ? { ...edge.markerEnd, color: isCurrent ? 'var(--accent)' : isNext ? 'var(--info)' : 'var(--good)' }
            : edge.markerEnd,
          data: {
            ...edge.data,
            playbackActive: isCurrent,
            playbackOutgoing: isNext,
            playbackVisited: isPast,
            pulse: !reducedMotion && (isCurrent || isNext),
            dimmed: !isCurrent && !isPast && !isNext,
          },
        };
      });
      const wNodes = layoutNodes.map((node) => {
        const playbackState: 'active' | 'visited' | 'pending' =
          node.id === currentStep.nodeId
            ? 'active'
            : visitedNodes.has(node.id)
              ? 'visited'
              : 'pending';
        const isImmediateTarget = currentStep.outgoingEdges.some((e) => e.target === node.id);
        return {
          ...node,
          data: {
            ...node.data,
            playbackState,
            playbackStepNumber: stepIndexByNode.get(node.id),
            highlighted: node.id === currentStep.nodeId,
            dimmed: playbackState === 'pending' && !isImmediateTarget,
          },
        };
      });
      return { nodes: wNodes, edges: wEdges };
    }

    const canFocusNode = selectedNodeId && layoutNodes.some((node) => node.id === selectedNodeId);
    if (!canFocusNode && !selectedEdgeId) return { nodes: layoutNodes, edges: layoutEdges };
    const pulseEdgeId = selectedEdgeId
      ?? layoutEdges.find((edge) => edge.source === selectedNodeId)?.id
      ?? layoutEdges.find((edge) => edge.target === selectedNodeId)?.id;
    const connected = new Set<string>();
    if (selectedNodeId) connected.add(selectedNodeId);
    const edges = layoutEdges.map((edge) => {
      if (!edge.data) return edge;
      const related = edge.id === selectedEdgeId || edge.source === selectedNodeId || edge.target === selectedNodeId;
      if (related) {
        connected.add(edge.source);
        connected.add(edge.target);
      }
      return {
        ...edge,
        markerEnd: related && typeof edge.markerEnd === 'object'
          ? { ...edge.markerEnd, color: 'var(--workspace-route)' }
          : edge.markerEnd,
        data: {
          ...edge.data,
          highlighted: related,
          dimmed: !related,
          pulse: !reducedMotion && edge.id === pulseEdgeId,
        },
      };
    });
    const nodes = layoutNodes.map((node) => ({
      ...node,
      data: { ...node.data, dimmed: !connected.has(node.id), highlighted: node.id === selectedNodeId },
    }));
    return { nodes, edges };
  }, [
    currentStep,
    layoutEdges,
    layoutNodes,
    reducedMotion,
    safeStepIdx,
    selectedEdgeId,
    selectedNodeId,
    walkthroughOpen,
    walkthroughSteps,
  ]);

  function jumpToNode(node: IntelligenceGraphNode) {
    setScopeNodeId(node.id);
    setSearchOpen(false);
    selectNode(node.id);
    searchRef.current?.blur();
  }

  useEffect(() => {
    if (layoutNodes.length === 0) return;
    const id = window.setTimeout(refit, 70);
    return () => window.clearTimeout(id);
  }, [direction, collapsedLayers, activeLayers, layoutNodes.length, scope, inspectorOpen, refit]);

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
        setEdgeSelection(null);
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

  function inspectEdge(edge: Edge<SystemEdgePayload>) {
    setSelectedNodeId(null);
    const raw = (intelligence?.graph.edges ?? []).find(
      (item) => `edge:${item.from}->${item.to}:${item.kind}` === edge.id,
    );
    setEdgeSelection({
      id: edge.id,
      raw: raw ?? {
        from: edge.source,
        to: edge.target,
        kind: edge.data?.kind ?? 'depends-on',
        evidence: edge.data?.evidence,
        confidence: edge.data?.confidence,
        inferred: Boolean(edge.data?.inferred),
      },
    });
  }

  const currentImport = imports.find((item) => item.id === intelligence.import_id);
  const selectedLayer = selectedRaw ? classifyNodeLayer(selectedRaw) : 'backend';
  const selectedLayerMeta = LAYER_META[selectedLayer];

  return (
    <div
      ref={containerRef}
      className="atlas-map relative flex w-full overflow-hidden"
    >
      <div
        className="reporx-flow relative flex-1 min-w-0"
        onKeyDownCapture={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          if (!(event.target instanceof Element)) return;
          const id = event.target.getAttribute('data-id');
          if (!id) return;
          if (event.target.matches('.react-flow__node')) {
            event.preventDefault();
            event.stopPropagation();
            selectNode(id);
          } else if (event.target.matches('.react-flow__edge')) {
            const edge = edges.find((item) => item.id === id);
            if (!edge) return;
            event.preventDefault();
            event.stopPropagation();
            inspectEdge(edge);
          }
        }}
      >
        <ReactFlow
          aria-label="System architecture graph"
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={() => {}}
          onEdgesChange={() => {}}
          onNodeClick={(_, node) => selectNode(node.id)}
          onEdgeClick={(_, edge) => inspectEdge(edge)}
          onPaneClick={() => {
            selectNode(null, false);
            setEdgeSelection(null);
          }}
          fitView
          fitViewOptions={{ padding: MAP_PADDING, maxZoom: 1.2 }}
          onlyRenderVisibleElements={nodes.length > 90}
          nodesDraggable={false}
          nodesConnectable={false}
          minZoom={0.2}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="var(--workspace-rule)"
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
          <FlowPanel position="top-left" className="!m-3 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2">
            <div className="atlas-map-toolbar atlas-glass">
              <div className="flex items-center gap-2 pr-1">
                <Network className="h-3.5 w-3.5 text-[var(--accent)]" />
                <h1 title={activeProject?.name}>System Map</h1>
              </div>

              <span className="h-4 w-[1px] bg-[var(--border)]" />

              <div className="atlas-map-search" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false);
              }}>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  ref={searchRef}
                  aria-label="Search graph nodes"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && matches[0]) jumpToNode(matches[0]);
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Search nodes..."
                  className="h-7 w-36 rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] pl-7 pr-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none sm:w-44"
                />
                {search && searchOpen && (
                  <div className="atlas-map-results">
                    <p role="status">{matches.length ? `${matches.length} matching nodes` : 'No matching nodes'}</p>
                    <ul aria-label="Matching graph nodes">
                      {matches.slice(0, 8).map((node) => (
                        <li key={node.id}>
                          <button type="button" onClick={() => { searchRef.current?.focus(); jumpToNode(node); }}>
                            {node.label}<small>{node.file ?? node.kind}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={walkthroughOpen ? stopWalkthrough : startWalkthrough}
                aria-pressed={walkthroughOpen}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[5px] border px-2.5 text-[11px] font-medium transition ${
                  walkthroughOpen
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]'
                }`}
              >
                {walkthroughOpen ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span>{walkthroughOpen ? 'Stop Flow' : 'Start Flow'}</span>
              </button>

              <button type="button" className="btn btn-sm" aria-expanded={layerMenuOpen} disabled={Boolean(scope)} onClick={() => setLayerMenuOpen(!layerMenuOpen)}>
                <Layers size={13} /> Layers
              </button>
              {layerMenuOpen && !scope && <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Graph layers">
                {ALL_LAYERS.map((layer) => {
                  const meta = LAYER_META[layer];
                  const active = activeLayers.has(layer);
                  return (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => toggleLayerFilter(layer)}
                      aria-pressed={active}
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
              </div>}

              <button
                type="button"
                onClick={() => {
                  if (scope) {
                    setScopeNodeId(null);
                    selectNode(null, false);
                  } else {
                    setGroupOverride({
                      key: importKey,
                      layers: collapsedLayers.size > 0 ? NO_GROUPING : new Set(ALL_LAYERS),
                    });
                  }
                }}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[5px] border px-2.5 text-[11px] font-medium transition ${
                  collapsedLayers.size > 0
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{scope ? 'Overview' : collapsedLayers.size > 0 ? 'Expand all' : 'Group layers'}</span>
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
                onClick={refit}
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
                  aria-label="Previous node"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={goForwardHistory}
                  disabled={historyIdx >= history.length - 1}
                  aria-label="Next node"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowMinimap((prev) => !prev)}
                aria-pressed={showMinimap}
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
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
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

          {/* Walkthrough Playback Deck */}
          {walkthroughOpen && walkthroughSteps.length > 0 && currentStep && (
            <FlowPanel position="bottom-center" className="!mb-14 !mx-3 w-[calc(100%-24px)] max-w-[760px]">
              <div className="atlas-glass rounded-[10px] border border-[var(--border-strong)] p-3 shadow-[var(--shadow-overlay)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="accent">Architecture Walkthrough — Static Analysis</Badge>
                    <span className="font-mono text-[11px] text-[var(--text-primary)]">
                      Step {safeStepIdx + 1} / {walkthroughSteps.length}
                      {safeStepIdx === walkthroughSteps.length - 1 ? ' · Completed' : ''}
                    </span>
                    <span className="truncate font-mono text-[11px] text-[var(--accent)]">
                      {rawById.get(currentStep.nodeId)?.label ?? currentStep.nodeId}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setWalkthroughPlaying(false);
                        setWalkthroughStepIdx((prev) => Math.max(0, prev - 1));
                      }}
                      disabled={safeStepIdx <= 0}
                      aria-label="Step backward"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (safeStepIdx >= walkthroughSteps.length - 1) {
                          setWalkthroughStepIdx(0);
                          setWalkthroughPlaying(true);
                        } else {
                          setWalkthroughPlaying((p) => !p);
                        }
                      }}
                      aria-label={walkthroughPlaying ? 'Pause walkthrough' : 'Play or resume walkthrough'}
                      className="inline-flex h-7 items-center gap-1 rounded-[5px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-medium text-[var(--accent)]"
                    >
                      {walkthroughPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{walkthroughPlaying ? 'Pause' : safeStepIdx >= walkthroughSteps.length - 1 ? 'Replay' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWalkthroughPlaying(false);
                        setWalkthroughStepIdx((prev) => Math.min(prev + 1, walkthroughSteps.length - 1));
                      }}
                      disabled={safeStepIdx >= walkthroughSteps.length - 1}
                      aria-label="Step forward"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWalkthroughStepIdx(0);
                        setWalkthroughPlaying(true);
                      }}
                      aria-label="Restart walkthrough"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <select
                      aria-label="Playback speed"
                      value={walkthroughSpeedMs}
                      onChange={(e) => setWalkthroughSpeedMs(Number(e.target.value))}
                      className="h-7 rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-1.5 font-mono text-[10.5px] text-[var(--text-primary)]"
                    >
                      <option value={1700}>0.5x</option>
                      <option value={1100}>1x</option>
                      <option value={550}>2x</option>
                    </select>
                    <button
                      type="button"
                      onClick={stopWalkthrough}
                      aria-label="Stop walkthrough"
                      className="inline-flex h-7 items-center gap-1 rounded-[5px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--text-secondary)]">
                  <span>
                    {currentStep.incomingEdgeId ? (
                      <>
                        Arrived via{' '}
                        <code className="font-mono text-[var(--accent)]">
                          {layoutEdges.find((e) => e.id === currentStep.incomingEdgeId)?.data?.kind ?? 'link'}
                        </code>{' '}
                        from{' '}
                        <strong className="text-[var(--text-primary)]">
                          {rawById.get(walkthroughSteps[safeStepIdx - 1]?.nodeId ?? '')?.label ?? 'previous'}
                        </strong>
                      </>
                    ) : (
                      <>
                        Starting at{' '}
                        <strong className="text-[var(--text-primary)]">
                          {rawById.get(currentStep.nodeId)?.label ?? currentStep.nodeId}
                        </strong>{' '}
                        ({rawById.get(currentStep.nodeId)?.kind ?? 'module'})
                      </>
                    )}
                    {walkthroughSteps[safeStepIdx + 1] && (
                      <>
                        {' → next '}
                        <code className="font-mono text-[var(--info)]">
                          {layoutEdges.find((e) => e.id === walkthroughSteps[safeStepIdx + 1].incomingEdgeId)?.data?.kind ?? 'flows-to'}
                        </code>{' '}
                        <strong className="text-[var(--text-primary)]">
                          {rawById.get(walkthroughSteps[safeStepIdx + 1].nodeId)?.label ?? ''}
                        </strong>
                      </>
                    )}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-[11px]">
                  <label className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <span className="shrink-0 font-mono text-[10px] uppercase">Entrypoint:</span>
                    <select
                      aria-label="Walkthrough entrypoint"
                      value={activeEntryId ?? ''}
                      onChange={(e) => {
                        setWalkthroughEntryId(e.target.value);
                        setWalkthroughStepIdx(0);
                      }}
                      className="max-w-[200px] rounded-[5px] border border-[var(--border)] bg-[var(--bg-page)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-primary)]"
                    >
                      {entryCandidates.slice(0, 40).map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.data.raw.label} ({cand.data.layer})
                        </option>
                      ))}
                    </select>
                  </label>

                  {currentStep.outgoingEdges.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--text-muted)]">
                        <GitFork className="h-3 w-3" /> Branch:
                      </span>
                      {currentStep.outgoingEdges.slice(0, 4).map((edge) => {
                        const chosen = branchChoices[currentStep.nodeId] ?? currentStep.outgoingEdges[0]?.id;
                        const activeBranch = chosen === edge.id;
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            onClick={() => {
                              setBranchChoices((prev) => ({ ...prev, [currentStep.nodeId]: edge.id }));
                              setWalkthroughStepIdx((prev) => prev + 1);
                            }}
                            className={`rounded-[5px] border px-2 py-0.5 font-mono text-[10px] ${
                              activeBranch
                                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {edge.data?.kind ?? 'next'} → {rawById.get(edge.target)?.label ?? edge.target}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {rawById.get(currentStep.nodeId)?.file && (
                    <button
                      type="button"
                      onClick={() => {
                        const raw = rawById.get(currentStep.nodeId);
                        if (!raw?.file) return;
                        openCodeFile(raw.file, raw.line ?? null);
                        onNavigate('code_explorer');
                      }}
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--accent)] hover:underline"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>Open Source</span>
                    </button>
                  )}
                </div>
              </div>
            </FlowPanel>
          )}

          {/* Legend */}
          <FlowPanel position="bottom-left" className="atlas-map-counts !mb-11 !ml-3">
            <div className="flex items-center gap-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-overlay)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)] backdrop-blur-md">
              <span className="font-mono text-[var(--text-primary)]">
                {scope
                  ? `${nodes.length - 1} of ${scope.total} neighbors`
                  : `${nodes.length} shown / ${intelligence.graph.nodes.length} nodes`}
              </span>
              <span className="h-3 w-[1px] bg-[var(--border)]" />
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-[2px] w-4 bg-[var(--text-secondary)]" />
                <span>Observed</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-[2px] w-4 border-t-2 border-dashed border-[var(--warn)]" />
                <span>Inferred</span>
              </span>
            </div>
          </FlowPanel>
          {currentImport?.status === 'quarantined' && (
            <FlowPanel position="bottom-right" className="atlas-map-quarantine">Quarantined import</FlowPanel>
          )}
        </ReactFlow>
      </div>

      {/* Right Inspection Drawer (Node or Edge) */}
      <AnimatePresence>
        {(selectedRaw || selectedEdge) && (
          <motion.aside
            initial={reducedMotion ? false : { x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 1 } : { x: 20, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            aria-label="Graph evidence inspector"
            className="atlas-map-inspector atlas-glass absolute inset-y-0 right-0 z-30 flex w-full max-w-[390px] flex-col border-l border-[var(--glass-border)] shadow-[var(--shadow-overlay)] lg:static"
          >
            <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              {selectedRaw ? (
                <div className="min-w-0">
                  <p className="atlas-map-inspector-title mb-2">Node evidence</p>
                  <div className="flex flex-wrap items-center gap-2">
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
                  <p className="atlas-map-inspector-title mb-2">Relationship evidence</p>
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
                  setEdgeSelection(null);
                }}
                aria-label="Close inspector"
                className="rounded-[5px] p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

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
                      <strong className="mono">{selectedEdge.confidence ?? 'Unreported'}</strong>
                    </div>
                    <div>
                      <span>Resolution</span>
                      <strong className="mono">
                        {selectedEdge.evidence === 'grouped relationship' ? 'Grouped' : selectedEdge.inferred ? 'Heuristic' : 'Statically resolved'}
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
                    {selectedRaw.kind !== 'layer-group' && scopeNodeId !== selectedRaw.id && (
                      <Button size="sm" variant="subtle" onClick={() => setScopeNodeId(selectedRaw.id)}>
                        Show neighbors
                      </Button>
                    )}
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
                          <span className="mono break-all text-[var(--text-primary)]">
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
                        {selectedRaw.confidence ?? 'Unreported'}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Verification</span>
                      <span className="mono text-[var(--text-primary)]">
                        {selectedRaw.kind === 'layer-group' ? 'Grouped' : selectedRaw.inferred ? 'Inferred' : 'Static'}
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
