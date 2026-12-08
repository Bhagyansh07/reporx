'use client';

import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { SystemEdgePayload } from '../../lib/graph-mapper';

export function SystemEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
  selected,
}: EdgeProps<Edge<SystemEdgePayload>>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isHighlighted = Boolean(selected || data?.highlighted);
  const isInferred = Boolean(data?.inferred);

  const strokeColor = isHighlighted
    ? 'var(--accent)'
    : isInferred
      ? 'rgba(215, 169, 95, 0.55)'
      : 'rgba(230, 237, 218, 0.24)';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={isHighlighted ? 'edge-animated-flow' : undefined}
        style={{
          stroke: strokeColor,
          strokeWidth: isHighlighted ? 2 : 1.25,
          strokeDasharray: isInferred && !isHighlighted ? '5 5' : undefined,
          opacity: data?.dimmed ? 0.2 : 1,
          transition: 'opacity 150ms ease, stroke 150ms ease',
        }}
      />
      {(isHighlighted || selected) && data?.kind && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'none',
            }}
            className="rounded-[5px] border border-[var(--border-strong)] bg-[var(--surface-overlay)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-primary)] shadow-md"
          >
            {data.kind}
            {isInferred ? ' · inferred' : ''}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
