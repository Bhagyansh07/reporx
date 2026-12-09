'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  FileText,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { ALL_DOCS, getDocsByCategory } from '../../lib/docs';
import { SITE } from '../../lib/site';
import { ThemeToggle } from '../../lib/theme';
import { BrandMark } from '../BrandMark';

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export function DocsShell({
  activeSlug,
  toc = [],
  children,
}: {
  activeSlug?: string;
  toc?: TocHeading[];
  children: ReactNode;
}) {
  const groups = useMemo(() => getDocsByCategory(), []);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_DOCS.slice(0, 8);
    return ALL_DOCS.filter((doc) => {
      if (
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q) ||
        doc.category.toLowerCase().includes(q)
      ) {
        return true;
      }
      return doc.blocks.some((b) => {
        if ('text' in b) return b.text.toLowerCase().includes(q);
        if ('items' in b) return b.items.some((i) => i.toLowerCase().includes(q));
        return false;
      });
    }).slice(0, 12);
  }, [query]);

  return (
    <div
      data-surface="editorial"
      className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]"
    >
      {/* Top Documentation Bar */}
      <header className="atlas-glass sticky top-0 z-40 h-14 border-b border-[var(--border)]">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle documentation navigation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] text-[var(--text-primary)] lg:hidden"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <BrandMark size={24} tone="light" />
            <span className="h-4 w-[1px] bg-[var(--border)] max-[419px]:hidden" />
            <Link
              href="/docs/"
              className="font-mono text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] max-[419px]:hidden"
            >
              Documentation
            </Link>
          </div>

          {/* Search Trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden h-8 w-full max-w-sm items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] px-3 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] md:flex"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              <span>Search documentation...</span>
            </span>
            <kbd className="rounded border border-[var(--border)] bg-[var(--surface-main)] px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search documentation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-page)] text-[var(--text-secondary)] md:hidden"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            <Link
              href="/"
              className="hidden text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline"
            >
              Product
            </Link>
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              <span>GitHub</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
            <ThemeToggle />
            <Link className="btn btn-primary btn-sm" href={SITE.app} aria-label="Open workspace">
              <ArrowRight size={15} className="sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">Open workspace</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 top-14 z-40 bg-black/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="h-full w-72 overflow-y-auto border-r border-[var(--border)] bg-[var(--surface-main)] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent
              groups={groups}
              activeSlug={activeSlug}
              onSelect={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Three-Part Desktop Layout */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_212px]">
        {/* Left Sidebar */}
        <aside className="hidden border-r border-[var(--border)] bg-[var(--bg-page)] px-4 py-7 lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-1">
            <SidebarContent groups={groups} activeSlug={activeSlug} />
          </div>
        </aside>

        {/* Main Article Column */}
        <main className="min-w-0 bg-[var(--surface-main)] px-5 py-8 sm:px-10 sm:py-10">
          <div className="mx-auto max-w-[760px]">
            {toc.length > 0 && (
              <div className="mb-6 rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] xl:hidden">
                <button
                  type="button"
                  onClick={() => setMobileTocOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]"
                >
                  <span>On this page</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${mobileTocOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {mobileTocOpen && (
                  <ul className="space-y-1.5 border-t border-[var(--border)] px-3.5 py-3 text-xs">
                    {toc.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          onClick={() => setMobileTocOpen(false)}
                          className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          {item.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {children}
          </div>
        </main>

        {/* Right Table of Contents */}
        <aside className="hidden border-l border-[var(--border)] bg-[var(--bg-page)] px-5 py-10 xl:block">
          {toc.length > 0 && (
            <div className="sticky top-20">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                On this page
              </p>
              <ul className="mt-3 space-y-2 border-l border-[var(--border)] pl-3 text-[12.5px]">
                {toc.map((item) => (
                  <li key={item.id} className={item.level === 3 ? 'pl-2.5' : ''}>
                    <a
                      href={`#${item.id}`}
                      className="block leading-snug text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Search documentation"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-main)] shadow-[var(--shadow-overlay)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search guides, concepts, endpoints..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)]"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[380px] overflow-y-auto p-2">
              {searchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No documentation pages match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                searchResults.map((doc) => (
                  <Link
                    key={doc.slug}
                    href={`/docs/${doc.slug}/`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-start gap-3 rounded-[8px] px-3 py-2.5 transition hover:bg-[var(--surface-secondary)]"
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {doc.title}
                        </span>
                        <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                          {doc.category}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
                        {doc.summary}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarContent({
  groups,
  activeSlug,
  onSelect,
}: {
  groups: ReturnType<typeof getDocsByCategory>;
  activeSlug?: string;
  onSelect?: () => void;
}) {
  return (
    <nav className="space-y-6" aria-label="Documentation sections">
      <div>
        <Link
          href="/docs/"
          onClick={onSelect}
          className={`block rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium transition ${
            !activeSlug
              ? 'bg-[var(--accent)] font-semibold text-[var(--accent-text)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Documentation Home
        </Link>
      </div>

      {groups.map(({ category, articles }) => (
        <div key={category}>
          <div className="px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            {category}
          </div>
          <ul className="mt-2 space-y-0.5">
            {articles.map((article) => {
              const active = article.slug === activeSlug;
              return (
                <li key={article.slug}>
                  <Link
                    href={`/docs/${article.slug}/`}
                    onClick={onSelect}
                    className={`block rounded-[6px] px-2.5 py-1.5 text-[13px] transition ${
                      active
                        ? 'bg-[var(--accent)] font-medium text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {article.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
