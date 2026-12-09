'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { NAV, SITE } from '../../lib/site';
import { ThemeToggle } from '../../lib/theme';
import { BrandMark } from '../BrandMark';

const footerLinks = [
  { href: SITE.app, label: 'Workspace' },
  { href: SITE.docs, label: 'Documentation' },
  { href: SITE.changelog, label: 'Changelog' },
  { href: SITE.contact, label: 'Contact' },
  { href: '/docs/api-overview/', label: 'API reference' },
  { href: '/legal/privacy/', label: 'Privacy' },
  { href: '/legal/terms/', label: 'Terms' },
  { href: '/legal/disclosure/', label: 'Security disclosure' },
  { href: '/legal/acceptable-use/', label: 'Acceptable use' },
];

export function SiteShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div data-surface="editorial" className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      <a className="atlas-skip btn btn-primary" href="#main-content">Skip to content</a>
      <header className="atlas-site-header atlas-glass">
        <div className="atlas-site-nav atlas-wrap">
          <BrandMark size={28} tone="light" />

          <nav className="atlas-primary-nav" aria-label="Primary">
            {NAV.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
          </nav>

          <div className="atlas-site-controls">
            <ThemeToggle />
            <div className="atlas-account-nav">
              <Link href={SITE.login}>Sign in</Link>
              <Link className="atlas-nav-action" href={SITE.app}>Open workspace</Link>
            </div>
            <button
              type="button"
              className="atlas-site-menu"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls={mobileOpen ? 'atlas-mobile-site-nav' : undefined}
            >
              {mobileOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav id="atlas-mobile-site-nav" className="atlas-mobile-site-nav" aria-label="Mobile navigation">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}>{item.label}</Link>
            ))}
            <Link href={SITE.login} onClick={() => setMobileOpen(false)}>Sign in</Link>
            <Link className="atlas-nav-action" href={SITE.app} onClick={() => setMobileOpen(false)}>Open workspace</Link>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">{children}</main>

      <footer className="atlas-site-footer">
        <div className="atlas-wrap atlas-footer-main">
          <div>
            <BrandMark size={26} tone="light" />
            <p>Architecture and evidence from the source.</p>
          </div>
          <nav aria-label="Footer">
            {footerLinks.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}
            <a href={SITE.github} target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={12} /></a>
          </nav>
        </div>
        <div className="atlas-wrap atlas-footer-meta">&copy; {new Date().getFullYear()} RepoRx.</div>
      </footer>
    </div>
  );
}
