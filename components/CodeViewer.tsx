'use client';

import { useEffect, useRef } from 'react';
import { Highlight, type PrismTheme } from 'prism-react-renderer';
import { CopyButton } from './ui';

const sourceTheme: PrismTheme = {
  plain: { color: 'var(--code-fg)', backgroundColor: 'var(--code-bg)' },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: 'var(--code-comment)', fontStyle: 'italic' } },
    { types: ['keyword', 'operator', 'boolean', 'builtin'], style: { color: 'var(--code-keyword)', fontWeight: '600' } },
    { types: ['string', 'attr-value', 'char'], style: { color: 'var(--code-string)' } },
    { types: ['number', 'constant', 'symbol'], style: { color: 'var(--code-number)' } },
    { types: ['function', 'class-name', 'tag'], style: { color: 'var(--code-function)' } },
    { types: ['punctuation'], style: { color: 'var(--code-fg)' } },
  ],
};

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
  const viewport = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroll = viewport.current;
    const line = target.current;
    if (!scroll || !line) return;
    const lineTop = line.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    scroll.scrollTop = Math.max(0, lineTop - scroll.clientHeight / 3);
  }, [code, highlightLine, path, startLine]);

  return (
    <div className="atlas-code-viewer flex min-h-0 flex-col overflow-hidden">
      {showHeader && (
        <div className="flex items-center justify-between gap-3 border-b border-[var(--code-border)] bg-[var(--surface-subtle)] px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 bg-[var(--accent)]" aria-hidden="true" />
            <span className="mono truncate text-xs text-[var(--text-primary)]">
              {path || 'source.ts'}
            </span>
            <span className="shrink-0 rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--text-secondary)]">
              {lang}
            </span>
          </div>
          <div className="shrink-0"><CopyButton value={code} label="Copy" size="xs" /></div>
        </div>
      )}
      <div className="relative min-h-0 overflow-auto" ref={viewport} tabIndex={0} role="region" aria-label={path ? `Source file ${path}` : "Source code"} style={{ maxHeight }}>
        <Highlight theme={sourceTheme} code={code.trimEnd()} language={lang}>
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
                    ref={isTarget ? target : undefined}
                    data-source-line={lineNumber}
                    aria-current={isTarget ? "location" : undefined}
                    className={`flex px-3 ${
                      isTarget
                        ? 'atlas-code-line-active'
                        : 'hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <span className="atlas-code-number mr-4 inline-block w-9 shrink-0 select-none text-right text-[11px]">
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
