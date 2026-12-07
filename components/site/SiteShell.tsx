import Link from "next/link";
import type { ReactNode } from "react";
import { NAV, SITE } from "../../lib/site";

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      <header className="site-header">
        <div className="site-wrap site-header-inner">
          <Link className="site-brand" href="/">
            <span className="site-mark" aria-hidden="true"><span /><span /><span /><span /></span>
            <span className="site-brand-text"><strong>RepoRx</strong><small>Engineering intelligence</small></span>
          </Link>
          <nav className="site-nav" aria-label="Primary">
            {NAV.map((item) => <Link key={item.href} href={item.href} className="site-nav-link">{item.label}</Link>)}
          </nav>
          <div className="site-actions">
            <Link className="btn btn-ghost btn-sm" href={SITE.login}>Log in</Link>
            <Link className="btn btn-primary btn-sm" href={SITE.app}>Open workspace</Link>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-wrap site-footer-inner">
          <div>
            <div className="site-brand-text"><strong>RepoRx</strong><small>{SITE.tagline}</small></div>
            <p className="site-footer-copy">An honest, evidence-first code review and engineering intelligence workspace. Demo data is clearly labeled. No fake scanner or runtime claims.</p>
          </div>
          <div className="site-footer-cols">
            <div>
              <p className="site-footer-head">Product</p>
              <Link href="/app/">Workspace</Link>
              <Link href="/docs/">Docs</Link>
              <Link href="/changelog/">Changelog</Link>
              <Link href="/beta/">Early access</Link>
            </div>
            <div>
              <p className="site-footer-head">Company</p>
              <Link href="/contact/">Contact</Link>
              <a href={SITE.github} target="_blank" rel="noreferrer">GitHub</a>
            </div>
            <div>
              <p className="site-footer-head">Legal</p>
              <Link href="/legal/privacy/">Privacy</Link>
              <Link href="/legal/terms/">Terms</Link>
              <Link href="/legal/cookies/">Cookies</Link>
              <Link href="/legal/acceptable-use/">Acceptable use</Link>
              <Link href="/legal/subprocessors/">Subprocessors</Link>
              <Link href="/legal/disclosure/">Vulnerability disclosure</Link>
            </div>
          </div>
        </div>
        <div className="site-wrap site-footer-bottom">
          <span>? {new Date().getFullYear()} RepoRx. Open-source project.</span>
          <span>Built for real demos, not fake claims.</span>
        </div>
      </footer>
    </div>
  );
}
