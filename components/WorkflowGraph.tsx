'use client';

import { useMemo } from 'react';
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react';
import BuildNode from './BuildNode';
import type { FlowEdge, FlowNode } from '../lib/types';

const nodeTypes = { buildNode: BuildNode };
const edgeColor: Record<string, string> = {
  queued: '#555', running: '#3794ff', passed: '#4e8a4a', failed: '#c74e4e', blocked: '#b89500',
};

export default function WorkflowGraph({
  nodes,
  edges,
  selectedId,
  onSelect,
}: {
  nodes: FlowNode[];
  edges: FlowEdge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const rfNodes: Node[] = useMemo(() => nodes.map((n, i) => ({
    id: n.id,
    type: 'buildNode',
    position: { x: 70 + i * 280, y: 120 + (i % 2) * 170 },
    data: { label: n.label, status: n.status, detail: n.detail, kind: n.kind, ms: n.ms },
    selected: selectedId === n.id,
  })), [nodes, selectedId]);

  const statusById = useMemo(() => Object.fromEntries(nodes.map(n => [n.id, n.status])), [nodes]);

  const rfEdges: Edge[] = useMemo(() => edges.map((e) => {
    const s = statusById[e.source] || 'queued';
    const active = s === 'running' || s === 'passed';
    const c = edgeColor[s] || '#555';
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'smoothstep',
      animated: s === 'running',
      style: { stroke: c, strokeWidth: active ? 2.2 : 1.5, strokeDasharray: s === 'queued' ? '5 5' : undefined },
      markerEnd: { type: 'arrowclosed', color: c },
      pathOptions: { borderRadius: 14 },
    };
  }), [edges, statusById]);

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.2 }}
      onNodeClick={(_, node) => onSelect(node.id)}
      proOptions={{ hideAttribution: true }}
      minZoom={0.3}
      maxZoom={1.8}
      style={{ background: '#1a1a1a' }}
    >
      <Background color="#333" gap={24} size={1} />
      <MiniMap
        pannable
        zoomable
        nodeColor={(n) => {
          const s = (n.data as { status?: string }).status;
          return s === 'passed' ? '#3f7a3a' : s === 'running' ? '#2a5f9e' : s === 'failed' ? '#8a3030' : '#444';
        }}
        style={{ background: '#252526', border: '1px solid #3c3c3c' }}
        maskColor="rgba(0,0,0,0.55)"
      />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
