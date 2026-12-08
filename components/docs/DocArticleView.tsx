import Link from 'next/link';
import { AlertTriangle, ArrowLeft, ArrowRight, Info } from 'lucide-react';
import type { DocArticle } from '../../lib/docs/types';
import { getAdjacentDocs } from '../../lib/docs';
import { Badge, CopyButton } from '../ui';
import { DocsShell, type TocHeading } from './DocsShell';

export function DocArticleView({ article }: { article: DocArticle }) {
  const toc: TocHeading[] = article.blocks
    .filter((b): b is Extract<typeof b, { type: 'h2' | 'h3' }> => b.type === 'h2' || b.type === 'h3')
    .map((b) => ({
      id: b.id,
      text: b.text,
      level: b.type === 'h2' ? 2 : 3,
    }));

  const { prev, next } = getAdjacentDocs(article.slug);

  return (
    <DocsShell activeSlug={article.slug} toc={toc}>
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
        <Link href="/docs/" className="hover:text-[var(--text-primary)]">
          Docs
        </Link>
        <span>/</span>
        <span>{article.category}</span>
        <span>/</span>
        <span className="text-[var(--text-primary)]">{article.title}</span>
      </nav>

      {/* Header */}
      <header className="mt-4 border-b border-[var(--border)] pb-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            {article.title}
          </h1>
          {article.status && (
            <Badge tone={article.status === 'Config-dependent' ? 'warn' : 'info'}>
              {article.status}
            </Badge>
          )}
        </div>
        <p className="mt-3 text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
          {article.summary}
        </p>
      </header>

      {/* Content Blocks */}
      <article className="mt-7 space-y-5">
        {article.blocks.map((block, idx) => {
          if (block.type === 'h2') {
            return (
              <h2
                key={`${block.id}-${idx}`}
                id={block.id}
                className="scroll-mt-20 pt-4 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
              >
                {block.text}
              </h2>
            );
          }
          if (block.type === 'h3') {
            return (
              <h3
                key={`${block.id}-${idx}`}
                id={block.id}
                className="scroll-mt-20 pt-2 text-base font-semibold text-[var(--text-primary)]"
              >
                {block.text}
              </h3>
            );
          }
          if (block.type === 'p') {
            return (
              <p key={idx} className="text-[14.5px] leading-[1.7] text-[var(--text-secondary)]">
                {block.text}
              </p>
            );
          }
          if (block.type === 'ul') {
            return (
              <ul
                key={idx}
                className="list-disc space-y-2 pl-5 text-[14.5px] leading-[1.65] text-[var(--text-secondary)]"
              >
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            );
          }
          if (block.type === 'code') {
            return (
              <div
                key={idx}
                className="overflow-hidden rounded-[8px] border border-[var(--code-border)] bg-[var(--code-bg)]"
              >
                <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#A5AB9B]">
                    {block.filename && <span>{block.filename}</span>}
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">
                      {block.language}
                    </span>
                  </div>
                  <CopyButton value={block.code} label="Copy" size="xs" />
                </div>
                <pre className="m-0 overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.65] text-[var(--code-fg)]">
                  <code>{block.code}</code>
                </pre>
              </div>
            );
          }
          if (block.type === 'callout') {
            const isWarn = block.tone === 'warn';
            return (
              <div
                key={idx}
                className={`flex items-start gap-3 rounded-[8px] border p-4 text-[13.5px] leading-relaxed ${
                  isWarn
                    ? 'border-[rgba(215,169,95,0.4)] bg-[var(--warn-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border)] bg-[var(--bg-page)] text-[var(--text-secondary)]'
                }`}
              >
                {isWarn ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                )}
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">{block.title}</div>
                  <p className="mt-1">{block.text}</p>
                </div>
              </div>
            );
          }
          if (block.type === 'table') {
            return (
              <div
                key={idx}
                className="overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)]"
              >
                <table className="table">
                  <thead>
                    <tr>
                      {block.headers.map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={cIdx === 0 || cell.startsWith('/') ? 'mono text-xs text-[var(--text-primary)]' : ''}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          return null;
        })}
      </article>

      {/* Previous / Next Navigation */}
      <nav
        aria-label="Article pagination"
        className="mt-12 grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-6 sm:grid-cols-2"
      >
        {prev ? (
          <Link
            href={`/docs/${prev.slug}/`}
            className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] p-4 transition hover:border-[var(--border-strong)]"
          >
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
              <ArrowLeft className="h-3 w-3" />
              <span>Previous</span>
            </div>
            <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
              {prev.title}
            </div>
          </Link>
        ) : (
          <div />
        )}
        {next ? (
          <Link
            href={`/docs/${next.slug}/`}
            className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] p-4 text-right transition hover:border-[var(--border-strong)]"
          >
            <div className="flex items-center justify-end gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
              <span>Next</span>
              <ArrowRight className="h-3 w-3" />
            </div>
            <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
              {next.title}
            </div>
          </Link>
        ) : (
          <div />
        )}
      </nav>
    </DocsShell>
  );
}
