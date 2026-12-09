import dagre from '@dagrejs/dagre';
import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type {
  Finding,
  IntelligenceGraphEdge,
  IntelligenceGraphNode,
  NodeLayerCategory,
  ProjectIntelligence,
} from './types';

export interface SystemNodePayload extends Record<string, unknown> {
  raw: IntelligenceGraphNode;
  layer: NodeLayerCategory;
  isCluster?: boolean;
  clusterCount?: number;
  findingsCount: number;
  dimmed?: boolean;
  highlighted?: boolean;
  playbackState?: 'active' | 'visited' | 'pending';
  playbackStepNumber?: number;
  direction: 'LR' | 'TB';
  onToggleCluster?: (layer: NodeLayerCategory) => void;
}

export interface SystemEdgePayload extends Record<string, unknown> {
  kind: string;
  evidence?: string;
  confidence?: string;
  inferred?: boolean;
  pulse?: boolean;
  playbackActive?: boolean;
  playbackOutgoing?: boolean;
  playbackVisited?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
}

export const LAYER_META: Record<
  NodeLayerCategory,
  { label: string; color: string; order: number }
> = {
  frontend: {
    label: 'Frontend',
    color: 'var(--cat-frontend)',
    order: 0,
  },
  api: {
    label: 'API',
    color: 'var(--cat-api)',
    order: 1,
  },
  backend: {
    label: 'Backend',
    color: 'var(--cat-backend)',
    order: 2,
  },
  data: {
    label: 'Data',
    color: 'var(--cat-data)',
    order: 3,
  },
  external: {
    label: 'External',
    color: 'var(--cat-external)',
    order: 4,
  },
};

export function classifyNodeLayer(node: IntelligenceGraphNode): NodeLayerCategory {
  const kind = (node.kind || '').toLowerCase();
  const path = (node.file || node.path || '').toLowerCase();
  // The index's app/ heuristic also matches Python server modules.
  if ((!node.layer || node.layer === 'frontend') && path.endsWith('.py')) {
    if (path.includes('/migrations/') || path.includes('/models/')) return 'data';
    if (path.includes('/api/') || path.includes('/routes/')) return 'api';
    if (path.includes('/db/') || path.includes('/services/')) return 'backend';
  }
  if (node.layer) return node.layer;

  if (
    kind === 'external-module' ||
    kind === 'unresolved-symbol' ||
    kind === 'external' ||
    kind === 'unresolved-route'
  ) {
    return 'external';
  }
  if (kind === 'model' || kind === 'prisma-model' || kind === 'table' || kind === 'schema') {
    return 'data';
  }
  if (
    kind === 'route' ||
    kind === 'middleware' ||
    kind === 'endpoint' ||
    kind === 'api-call' ||
    path.includes('/api/') ||
    path.includes('/routes/') ||
    path.endsWith('route.ts') ||
    path.endsWith('routes.py')
  ) {
    return 'api';
  }
  if (
    kind === 'page' ||
    kind === 'hook' ||
    kind === 'component' ||
    kind === 'frontend-service' ||
    path.endsWith('.tsx') ||
    path.endsWith('.jsx') ||
    path.startsWith('web/') ||
    (path.startsWith('app/') && !path.endsWith('.py')) ||
    path.startsWith('components/') ||
    path.includes('/frontend/')
  ) {
    return 'frontend';
  }
  return 'backend';
}

export function buildFlowElements({
  intelligence,
  findings,
  direction,
  activeLayers,
  collapsedLayers,
  onToggleCluster,
  scope,
}: {
  intelligence: ProjectIntelligence;
  findings: Finding[];
  direction: 'LR' | 'TB';
  activeLayers: Set<NodeLayerCategory>;
  collapsedLayers: Set<NodeLayerCategory>;
  onToggleCluster: (layer: NodeLayerCategory) => void;
  scope: ReadonlySet<string> | null;
}): {
  nodes: Node<SystemNodePayload>[];
  edges: Edge<SystemEdgePayload>[];
  rawById: Map<string, IntelligenceGraphNode>;
} {
  const rawNodes = intelligence.graph?.nodes ?? [];
  const rawEdges = intelligence.graph?.edges ?? [];
  const rawById = new Map<string, IntelligenceGraphNode>();

  const findingsByFile = new Map<string, number>();
  for (const f of findings) {
    if (f.file) {
      const norm = f.file.replace(/\\/g, '/');
      findingsByFile.set(norm, (findingsByFile.get(norm) ?? 0) + 1);
    }
  }

  const filteredRawNodes = rawNodes.filter((n) => {
    rawById.set(n.id, n);
    return scope ? scope.has(n.id) : activeLayers.has(classifyNodeLayer(n));
  });

  const nodeIdMap = new Map<string, string>();
  const flowNodes: Node<SystemNodePayload>[] = [];
  const clusterGroups = new Map<NodeLayerCategory, IntelligenceGraphNode[]>();

  for (const n of filteredRawNodes) {
    const layer = classifyNodeLayer(n);
    if (collapsedLayers.has(layer)) {
      const list = clusterGroups.get(layer) ?? [];
      list.push(n);
      clusterGroups.set(layer, list);
      nodeIdMap.set(n.id, `cluster:${layer}`);
    } else {
      nodeIdMap.set(n.id, n.id);
    }
  }

  for (const [layer, items] of clusterGroups.entries()) {
    const meta = LAYER_META[layer];
    const clusterId = `cluster:${layer}`;
    const clusterFindings = items.reduce((acc, item) => {
      const file = (item.file || item.path || '').replace(/\\/g, '/');
      return acc + (file ? findingsByFile.get(file) ?? 0 : 0);
    }, 0);

    const syntheticRaw: IntelligenceGraphNode = {
      id: clusterId,
      label: meta.label,
      kind: 'layer-group',
      layer,
      evidence: 'grouped-layer',
      description: `Grouped ${items.length} ${meta.label.toLowerCase()} modules. Expand to inspect individual files and symbols.`,
    };
    rawById.set(clusterId, syntheticRaw);

    flowNodes.push({
      id: clusterId,
      type: 'systemNode',
      ariaLabel: `${meta.label} group, ${items.length} modules`,
      position: { x: 0, y: 0 },
      data: {
        raw: syntheticRaw,
        layer,
        isCluster: true,
        clusterCount: items.length,
        findingsCount: clusterFindings,
        direction,
        onToggleCluster,
      },
    });
  }

  for (const n of filteredRawNodes) {
    const layer = classifyNodeLayer(n);
    if (collapsedLayers.has(layer)) continue;

    const fileKey = (n.file || n.path || '').replace(/\\/g, '/');
    const findingsCount = fileKey ? findingsByFile.get(fileKey) ?? 0 : 0;
    flowNodes.push({
      id: n.id,
      type: 'systemNode',
      ariaLabel: `${n.label}, ${n.kind}`,
      position: { x: 0, y: 0 },
      data: {
        raw: n,
        layer,
        findingsCount,
        direction,
      },
    });
  }

  const seenEdgeKeys = new Set<string>();
  const flowEdges: Edge<SystemEdgePayload>[] = [];

  for (const edge of rawEdges as IntelligenceGraphEdge[]) {
    const src = nodeIdMap.get(edge.from);
    const dst = nodeIdMap.get(edge.to);
    if (!src || !dst || src === dst) continue;

    const grouped = src !== edge.from || dst !== edge.to;
    const key = `${src}->${dst}:${edge.kind}${grouped && edge.inferred ? ":inferred" : ""}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);

    const edgeId = `edge:${key}`;
    flowEdges.push({
      id: edgeId,
      source: src,
      target: dst,
      type: 'systemEdge',
      ariaLabel: `${rawById.get(src)?.label ?? src} to ${rawById.get(dst)?.label ?? dst}, ${edge.kind}${edge.inferred ? ", inferred" : ""}`,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: 'var(--workspace-track)',
      },
      data: {
        kind: edge.kind,
        evidence: src === edge.from && dst === edge.to ? edge.evidence : "grouped relationship",
        confidence: src === edge.from && dst === edge.to ? edge.confidence : undefined,
        inferred: Boolean(edge.inferred),
      },
    });
  }

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 40 : 48,
    ranksep: direction === 'LR' ? 104 : 84,
    marginx: 28,
    marginy: 28,
  });

  const NODE_W = 216;
  const NODE_H = 78;

  for (const node of flowNodes) {
    g.setNode(node.id, { width: NODE_W, height: NODE_H });
  }
  for (const edge of flowEdges) {
    g.setEdge(edge.source, edge.target);
  }

  dagre.layout(g);

  const positionedNodes = flowNodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      position: {
        x: (pos?.x ?? 0) - NODE_W / 2,
        y: (pos?.y ?? 0) - NODE_H / 2,
      },
    };
  });

  return { nodes: positionedNodes, edges: flowEdges, rawById };
}
