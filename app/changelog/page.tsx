import Link from 'next/link';
import { SiteShell } from '../../components/site/SiteShell';

const RELEASES = [
  {
    version: 'v0.16.0',
    date: '2026-12-07',
    notes: [
      'Honesty fix: security and proof checks no longer report passed without scan evidence.',
      'Local rule execution vs unconfigured external scanners explicitly labeled.',
      'Added static intelligence graph, Code Explorer tree/file endpoints, PR Merge Guard, and isolated Guided Fix.',
      'Rebuilt public editorial site, multi-page documentation platform, and dark graphite workspace.',
    ],
  },
  {
    version: 'v0.15.1',
    date: '2026-12-05',
    notes: [
      'CI container smoke verification for production Docker image.',
      'Honest Ollama/LLM live vs fallback status reporting.',
    ],
  },
  {
    version: 'v0.15.0',
    date: '2026-12-05',
    notes: [
      'Demo authentication, run history, LLM routing, and unified UI + FastAPI serving.',
    ],
  },
  {
    version: 'v0.14.0',
    date: '2026-12-05',
    notes: [
      'Deploy, edge security, rate limits, admin, seed, and smoke script groundwork.',
    ],
  },
];

export default function ChangelogPage() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-[960px] px-5 py-14 sm:px-8 sm:py-20">
        <header className="border-b border-[var(--border)] pb-8">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
            Changelog
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
            Product &amp; Platform Releases
          </h1>
          <p className="mt-3 text-[15px] text-[var(--text-secondary)]">
            Recorded releases and milestones from the RepoRx development history.
          </p>
        </header>

        <div className="divide-y divide-[var(--border)]">
          {RELEASES.map((release) => (
            <article
              key={release.version}
              className="grid grid-cols-1 gap-4 py-8 sm:grid-cols-[160px_1fr]"
            >
              <div>
                <div className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                  {release.version}
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                  {release.date}
                </div>
              </div>
              <ul className="list-disc space-y-2 pl-5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                {release.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-6 border-t border-[var(--border)] pt-6 text-xs text-[var(--text-muted)]">
          Full documentation is available under <Link href="/docs/" className="underline text-[var(--text-primary)]">/docs</Link>.
        </div>
      </div>
    </SiteShell>
  );
}
