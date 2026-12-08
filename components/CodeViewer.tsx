'use client';

import { Highlight, themes } from 'prism-react-renderer';
import { CopyButton } from './ui';

export function inferLanguageFromPath(path?: string | null): string {
  if (!path) return 'typescript';
  const lower = path.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html')) return 'markup';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.sh')) return 'bash';
  return 'typescript';
}

export function CodeViewer({
  code,
  path,
  language,
  highlightLine,
  startLine = 1,
  maxHeight = '480px',
  showHeader = true,
}: {
  code: string;
  path?: string | null;
  language?: string;
  highlightLine?: number | null;
  startLine?: number;
  maxHeight?: string;
  showHeader?: boolean;
}) {
  const lang = language ?? inferLanguageFromPath(path);

  return (
    <div className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)] bg-[#0b111d]">
      {showHeader && (
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-mint)]/80" aria-hidden="true" />
            <span className="mono truncate text-xs text-slate-300">
              {path || 'source.ts'}
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
              {lang}
            </span>
          </div>
          <CopyButton value={code} label="Copy" size="xs" />
        </div>
      )}
      <div className="overflow-auto" style={{ maxHeight }}>
        <Highlight theme={themes.nightOwl} code={code.trimEnd()} language={lang}>
          {({ className, style, tokens, getLineProps, getTokenProps }) => (
            <pre
              className={`${className} m-0 py-3 font-mono text-[12px] leading-[1.65]`}
              style={{ ...style, background: 'transparent' }}
            >
              {tokens.map((line, i) => {
                const lineNumber = startLine + i;
                const isTarget = Boolean(highlightLine && lineNumber === highlightLine);
                const lineProps = getLineProps({ line });
                return (
                  <div
                    key={lineNumber}
                    {...lineProps}
                    className={`flex px-3 ${
                      isTarget
                        ? 'border-l-2 border-[var(--accent-mint)] bg-[rgba(117,230,193,0.12)]'
                        : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    <span className="mr-4 inline-block w-9 shrink-0 select-none text-right text-[11px] text-slate-500">
                      {lineNumber}
                    </span>
                    <span className="min-w-0 whitespace-pre">
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </span>
                  </div>
                );
              })}
            </pre>
          )}
        </Highlight>
      </div>
    </div>
  );
}
