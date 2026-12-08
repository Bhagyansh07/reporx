'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { NAV, SITE } from '../../lib/site';
import { BrandMark } from '../BrandMark';

export function SiteShell({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      data-surface="editorial"
      className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]"
    >
      <header
        className={`sticky top-0 z-40 h-16 transition-colors duration-150 ${
          scrolled
            ? 'border-b border-[var(--border)] bg-[var(--bg-page)]/95 backdrop-blur-sm'
            : 'border-b border-transparent bg-[var(--bg-page)]'
        }`}
      >
        <div className="mx-auto flex h-full w-full max-w-[1260px] items-center justify-between gap-6 px-5 sm:px-8">
          <BrandMark size={28} tone="light" />

          <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="whitespace-nowrap text-[13.5px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                {item.label}
              </Link>
            ))}
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap text-[13.5px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              <span>GitHub</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
            </a>
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            <Link className="btn btn-ghost btn-sm" href={SITE.login}>
              Sign in
            </Link>
            <Link className="btn btn-primary btn-sm" href={SITE.app}>
              Open workspace
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-main)] text-[var(--text-primary)] lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-b border-[var(--border)] bg-[var(--surface-main)] px-5 py-4 lg:hidden">
            <nav className="flex flex-col gap-1.5" aria-label="Mobile navigation">
              {NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-[6px] px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                >
                  {item.label}
                </Link>
              ))}
              <a
                href={SITE.github}
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileOpen(false)}
                className="rounded-[6px] px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
              >
                GitHub
              </a>
              <div className="mt-2 flex items-center gap-2 border-t border-[var(--border)] pt-3">
                <Link
                  className="btn btn-subtle btn-sm flex-1"
                  href={SITE.login}
                  onClick={() => setMobileOpen(false)}
                >
                  Sign in
                </Link>
                <Link
                  className="btn btn-primary btn-sm flex-1"
                  href={SITE.app}
                  onClick={() => setMobileOpen(false)}
                >
                  Open workspace
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface-main)]">
        <div className="mx-auto max-w-[1260px] px-5 py-14 sm:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.35fr_repeat(3,minmax(0,1fr))]">
            <div className="max-w-sm">
              <BrandMark size={26} tone="light" />
              <p className="mt-4 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                Codebase intelligence and visual architecture mapping. Static extraction, evidence-backed findings, and grounded AI review built without inflated claims.
              </p>
            </div>

            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Product
              </p>
              <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
                <li>
                  <Link href="/app/" className="hover:text-[var(--text-primary)]">
                    Workspace
                  </Link>
                </li>
                <li>
                  <Link href="/#product" className="hover:text-[var(--text-primary)]">
                    System Map
                  </Link>
                </li>
                <li>
                  <Link href="/#capabilities" className="hover:text-[var(--text-primary)]">
                    Capabilities
                  </Link>
                </li>
                <li>
                  <Link href="/changelog/" className="hover:text-[var(--text-primary)]">
                    Changelog
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Developers
              </p>
              <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
                <li>
                  <Link href="/docs/" className="hover:text-[var(--text-primary)]">
                    Documentation
                  </Link>
                </li>
                <li>
                  <Link href="/docs/api-overview/" className="hover:text-[var(--text-primary)]">
                    API Reference
                  </Link>
                </li>
                <li>
                  <a
                    href={SITE.github}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[var(--text-primary)]"
                  >
                    GitHub Repository
                  </a>
                </li>
                <li>
                  <Link href="/contact/" className="hover:text-[var(--text-primary)]">
                    Contact
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Legal
              </p>
              <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
                <li>
                  <Link href="/legal/privacy/" className="hover:text-[var(--text-primary)]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/legal/terms/" className="hover:text-[var(--text-primary)]">
                    Terms
                  </Link>
                </li>
                <li>
                  <Link href="/legal/disclosure/" className="hover:text-[var(--text-primary)]">
                    Security Disclosure
                  </Link>
                </li>
                <li>
                  <Link href="/legal/acceptable-use/" className="hover:text-[var(--text-primary)]">
                    Acceptable Use
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-6 text-xs text-[var(--text-muted)]">
            <span>&copy; {new Date().getFullYear()} RepoRx. Open-source engineering intelligence.</span>
            <span className="font-mono">Porcelain &amp; Graphite · Static AST + Evidence Ledger</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
