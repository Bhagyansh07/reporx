'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type Tone = 'neutral' | 'good' | 'bad' | 'warn' | 'accent' | 'info' | 'muted';

export function Panel({
  index,
  title,
  actions,
  children,
  className = '',
  flush = false,
}: {
  index?: string;
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`panel ${className}`}>
      {(index || title || actions) && (
        <header className="panel-head">
          <div className="panel-title">
            {index && <span className="panel-index">{index}</span>}
            {title && <h2>{title}</h2>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </header>
      )}
      <div className={flush ? 'panel-body flush' : 'panel-body'}>{children}</div>
    </section>
  );
}

export function Badge({
  tone = 'neutral',
  children,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className={`badge tone-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function StatusDot({ tone = 'neutral', pulse = false }: { tone?: Tone; pulse?: boolean }) {
  return <span className={`dot tone-${tone}${pulse ? ' pulse' : ''}`} aria-hidden="true" />;
}

export function Button({
  variant = 'ghost',
  size = 'md',
  loading = false,
  children,
  className = '',
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'danger' | 'subtle';
  size?: 'sm' | 'md';
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Meter({
  value,
  max = 100,
  tone = 'accent',
  label,
}: {
  value: number;
  max?: number;
  tone?: Tone;
  label?: string;
}) {
  const safeMax = max <= 0 ? 100 : max;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  return (
    <div className="meter-wrap">
      <div className="meter" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={safeMax}>
        <span className={`meter-fill tone-${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {label && <span className="meter-label">{label}</span>}
    </div>
  );
}

export function ViewHead({
  code,
  title,
  description,
  aside,
}: {
  code: string;
  title: string;
  description: string;
  aside?: ReactNode;
}) {
  return (
    <div className="view-head">
      <div className="view-head-main">
        <p className="view-code">{code}</p>
        <h1>{title}</h1>
        <p className="view-desc">{description}</p>
      </div>
      {aside && <div className="view-head-aside">{aside}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p className="empty-copy">{children}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function Mono({ children, dim = false }: { children: ReactNode; dim?: boolean }) {
  return <span className={dim ? 'mono mono-dim' : 'mono'}>{children}</span>;
}

export function KeyValue({
  items,
  columns = 2,
}: {
  items: Array<{ key: string; value: ReactNode; tone?: Tone }>;
  columns?: number;
}) {
  return (
    <dl className="kv" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.map((item) => (
        <div className="kv-item" key={item.key}>
          <dt>{item.key}</dt>
          <dd>{item.tone ? <Badge tone={item.tone}>{item.value}</Badge> : item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function toneForStatus(status: string): Tone {
  switch (status) {
    case 'passed':
    case 'ok':
    case 'live':
    case 'valid':
    case 'pass':
      return 'good';
    case 'failed':
    case 'fail':
    case 'down':
    case 'error':
    case 'critical':
    case 'high':
      return 'bad';
    case 'running':
    case 'blocked':
    case 'queued':
    case 'configured':
    case 'mock':
    case 'warn':
    case 'medium':
      return 'warn';
    case 'skipped':
    case 'unconfigured':
      return 'muted';
    default:
      return 'neutral';
  }
}

export function severityTone(severity: string): Tone {
  switch (severity) {
    case 'critical':
    case 'high':
      return 'bad';
    case 'medium':
      return 'warn';
    case 'low':
      return 'info';
    default:
      return 'neutral';
  }
}

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function formatCost(value: string | number | null | undefined): string {
  const cost = Number(value ?? 0);
  if (!Number.isFinite(cost) || cost <= 0) return '$0.00';
  return `$${cost.toFixed(cost < 0.01 ? 4 : 2)}`;
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
