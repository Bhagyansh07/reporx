import Link from 'next/link';
import { SiteShell } from '../components/site/SiteShell';

export default function NotFound() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-[760px] px-5 py-20 sm:px-8">
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-main)] p-8">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            404 · Not Found
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            Page not found
          </h1>
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            The requested route does not exist in this RepoRx build.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link className="btn btn-primary btn-sm" href="/">
              Back to home
            </Link>
            <Link className="btn btn-subtle btn-sm" href="/docs/">
              Documentation
            </Link>
            <Link className="btn btn-subtle btn-sm" href="/app/">
              Open workspace
            </Link>
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
