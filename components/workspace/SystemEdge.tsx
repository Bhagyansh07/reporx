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

  const isPlaybackActive = Boolean(data?.playbackActive);
  const isPlaybackVisited = Boolean(data?.playbackVisited);
  const isHighlighted = Boolean(selected || data?.highlighted || isPlaybackActive);
  const isInferred = Boolean(data?.inferred);

  const strokeColor = isHighlighted
    ? 'var(--accent)'
    : isPlaybackVisited
      ? 'var(--good)'
      : isInferred
        ? 'var(--workspace-inferred)'
        : 'var(--workspace-track)';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: strokeColor,
          strokeWidth: isPlaybackActive ? 2.5 : isHighlighted ? 2 : isPlaybackVisited ? 1.75 : 1.25,
          strokeDasharray: isInferred ? '5 5' : undefined,
          opacity: data?.dimmed ? 0.2 : 1,
          transition: 'opacity 150ms ease, stroke 150ms ease, stroke-width 150ms ease',
        }}
      />
      {(data?.pulse || isPlaybackActive) && (
        <circle r={isPlaybackActive ? '4' : '3'} className="atlas-map-edge-pulse">
          <animateMotion
            path={edgePath}
            dur={isPlaybackActive ? '0.9s' : '0.72s'}
            repeatCount={isPlaybackActive ? 'indefinite' : undefined}
            fill="freeze"
          />
          {!isPlaybackActive && (
            <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.8;1" dur="0.72s" fill="freeze" />
          )}
        </circle>
      )}
      {isHighlighted && data?.kind && (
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
