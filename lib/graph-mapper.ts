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
  direction: 'LR' | 'TB';
  onToggleCluster?: (layer: NodeLayerCategory) => void;
}

export interface SystemEdgePayload extends Record<string, unknown> {
  kind: string;
  evidence?: string;
  confidence?: string;
  inferred?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
}

export const LAYER_META: Record<
  NodeLayerCategory,
  { label: string; color: string; order: number }
> = {
  frontend: {
    label: 'Frontend',
    color: '#8DB79A', // muted sage
    order: 0,
  },
  api: {
    label: 'API',
    color: '#D7A95F', // muted ochre
    order: 1,
  },
  backend: {
    label: 'Backend',
    color: '#C98575', // muted terracotta
    order: 2,
  },
  data: {
    label: 'Data',
    color: '#A6A5BD', // muted lavender-grey
    order: 3,
  },
  external: {
    label: 'External',
    color: '#78ABA7', // muted teal
    order: 4,
  },
};

export function classifyNodeLayer(node: IntelligenceGraphNode): NodeLayerCategory {
  if (node.layer) return node.layer;
  const kind = (node.kind || '').toLowerCase();
  const path = (node.file || node.path || '').toLowerCase();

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
    path.startsWith('app/') ||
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
  searchQuery,
  selectedNodeId,
  selectedEdgeId,
  onToggleCluster,
}: {
  intelligence: ProjectIntelligence;
  findings: Finding[];
  direction: 'LR' | 'TB';
  activeLayers: Set<NodeLayerCategory>;
  collapsedLayers: Set<NodeLayerCategory>;
  searchQuery: string;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onToggleCluster: (layer: NodeLayerCategory) => void;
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
    return activeLayers.has(classifyNodeLayer(n));
  });

  const q = searchQuery.trim().toLowerCase();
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
      label: `${meta.label} (${items.length})`,
      kind: 'layer-group',
      layer,
      evidence: 'grouped-layer',
      confidence: 'high',
      description: `Grouped ${items.length} ${meta.label.toLowerCase()} modules. Expand to inspect individual files and symbols.`,
    };
    rawById.set(clusterId, syntheticRaw);

    flowNodes.push({
      id: clusterId,
      type: 'systemNode',
      position: { x: 0, y: 0 },
      data: {
        raw: syntheticRaw,
        layer,
        isCluster: true,
        clusterCount: items.length,
        findingsCount: clusterFindings,
        dimmed: Boolean(q && !meta.label.toLowerCase().includes(q)),
        highlighted: selectedNodeId === clusterId,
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
    const matchesSearch =
      !q ||
      n.label.toLowerCase().includes(q) ||
      (n.file || '').toLowerCase().includes(q) ||
      (n.kind || '').toLowerCase().includes(q);

    flowNodes.push({
      id: n.id,
      type: 'systemNode',
      position: { x: 0, y: 0 },
      data: {
        raw: n,
        layer,
        findingsCount,
        dimmed: Boolean(q && !matchesSearch),
        highlighted: selectedNodeId === n.id,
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

    const key = `${src}->${dst}:${edge.kind}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);

    const edgeId = `edge:${key}`;
    const isRelated = Boolean(
      (selectedNodeId && (src === selectedNodeId || dst === selectedNodeId)) ||
        selectedEdgeId === edgeId,
    );

    flowEdges.push({
      id: edgeId,
      source: src,
      target: dst,
      type: 'systemEdge',
      animated: isRelated,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: isRelated ? '#C6E96A' : 'rgba(230, 237, 218, 0.36)',
      },
      data: {
        kind: edge.kind,
        evidence: edge.evidence,
        confidence: edge.confidence,
        inferred: Boolean(edge.inferred),
        highlighted: isRelated,
        dimmed: Boolean((selectedNodeId || selectedEdgeId) && !isRelated),
      },
    });
  }

  if (selectedNodeId) {
    const connected = new Set<string>([selectedNodeId]);
    for (const e of flowEdges) {
      if (e.source === selectedNodeId) connected.add(e.target);
      if (e.target === selectedNodeId) connected.add(e.source);
    }
    for (const node of flowNodes) {
      if (!connected.has(node.id) && !q) {
        node.data.dimmed = true;
      }
    }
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
