'use client';

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import {
  AlertTriangle,
  Braces,
  CheckCircle2,
  Database,
  Expand,
  Globe,
  Layers,
  Server,
  Webhook,
} from 'lucide-react';
import { LAYER_META, type SystemNodePayload } from '../../lib/graph-mapper';

const LAYER_ICONS = {
  frontend: Globe,
  api: Server,
  backend: Braces,
  data: Database,
  external: Webhook,
};

export function SystemNode({ data, selected }: NodeProps<Node<SystemNodePayload>>) {
  const meta = LAYER_META[data.layer];
  const Icon = data.isCluster ? Layers : LAYER_ICONS[data.layer];
  const isHorizontal = data.direction === 'LR';
  const playback = data.playbackState;
  const isActive = playback === 'active';
  const isVisited = playback === 'visited';
  const isFocused = Boolean(selected || data.highlighted || isActive);

  return (
    <div
      data-focused={isFocused}
      data-playback={playback ?? 'idle'}
      className={`atlas-map-node group relative w-[216px] border px-3 py-2.5 text-left transition-[opacity,border-color,box-shadow] duration-150 ${
        isActive
          ? 'border-[var(--accent)] bg-[var(--surface-elevated)] ring-2 ring-[var(--accent)]/40 shadow-[0_0_0_4px_rgba(198,233,106,0.12)]'
          : isFocused
            ? 'border-[var(--accent)] bg-[var(--surface-elevated)]'
            : isVisited
              ? 'border-[var(--good)] bg-[var(--surface-main)]'
              : 'border-[var(--workspace-rule)] bg-[var(--surface-main)] hover:border-[var(--text-muted)]'
      } ${data.dimmed || playback === 'pending' ? 'opacity-35' : 'opacity-100'}`}
    >
      <Handle
        type="target"
        position={isHorizontal ? Position.Left : Position.Top}
        className="!h-2 !w-2 !border !border-[var(--bg-page)] !bg-[var(--text-muted)]"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] tracking-wide text-[var(--text-secondary)]">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: meta.color }}
          />
          <span>{data.isCluster ? 'Layer' : data.raw.kind}</span>
        </span>

        <div className="flex items-center gap-1">
          {typeof data.playbackStepNumber === 'number' && (
            <span
              className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                isActive
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'bg-[var(--good-soft)] text-[var(--good)]'
              }`}
            >
              #{data.playbackStepNumber}
            </span>
          )}
          {isActive && (
            <span className="rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              Active
            </span>
          )}
          {isVisited && !typeof data.playbackStepNumber && (
            <CheckCircle2 className="h-3 w-3 text-[var(--good)]" aria-label="Visited step" />
          )}
          {data.findingsCount > 0 && (
            <span
              title={`${data.findingsCount} finding(s) in this file`}
              className="inline-flex items-center gap-0.5 rounded-[4px] bg-[var(--bad-soft)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--bad)]"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              {data.findingsCount}
            </span>
          )}
          <Icon className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.75} />
        </div>
      </div>

      <div title={data.raw.label} className="mt-1.5 truncate font-mono text-[12px] font-semibold text-[var(--text-primary)]">
        {data.raw.label}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
          {data.isCluster
            ? `${data.clusterCount} modules`
            : data.raw.file || data.raw.path || data.raw.evidence || 'module'}
        </span>

        {data.isCluster && data.onToggleCluster && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onToggleCluster?.(data.layer);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-[var(--accent)] hover:bg-[var(--surface-secondary)]"
          >
            <Expand className="h-2.5 w-2.5" />
            <span>Expand</span>
          </button>
        )}
      </div>

      <Handle
        type="source"
        position={isHorizontal ? Position.Right : Position.Bottom}
        className="!h-2 !w-2 !border !border-[var(--bg-page)] !bg-[var(--text-secondary)]"
      />
    </div>
  );
}
