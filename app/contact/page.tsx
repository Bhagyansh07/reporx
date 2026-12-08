import { SiteShell } from '../../components/site/SiteShell';

const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '';
const securityEmail = process.env.NEXT_PUBLIC_SECURITY_EMAIL || '';

export default function ContactPage() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-[1040px] px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1fr]">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Contact
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Contact RepoRx
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              For engineering questions, bug reports, or self-hosting support, open an issue on GitHub or reach out via configured owner channels.
            </p>
          </div>

          <div className="space-y-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-main)] p-6">
            <div className="space-y-3 text-sm">
              <div className="border-b border-[var(--border)] pb-3">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  GitHub Repository
                </div>
                <a
                  href="https://github.com/Bhagyansh07/reporx"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block font-mono text-xs text-[var(--text-primary)] underline"
                >
                  github.com/Bhagyansh07/reporx
                </a>
              </div>
              <div className="border-b border-[var(--border)] pb-3">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  General Contact
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                  {contactEmail ? (
                    <a href={`mailto:${contactEmail}`} className="underline text-[var(--text-primary)]">
                      {contactEmail}
                    </a>
                  ) : (
                    'Not configured (set NEXT_PUBLIC_CONTACT_EMAIL)'
                  )}
                </div>
              </div>
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  Security Disclosure
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                  {securityEmail ? (
                    <a href={`mailto:${securityEmail}`} className="underline text-[var(--text-primary)]">
                      {securityEmail}
                    </a>
                  ) : (
                    'Not configured (set NEXT_PUBLIC_SECURITY_EMAIL)'
                  )}
                </div>
              </div>
            </div>

            <p className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Message delivery backend is not configured in this build, avoiding misleading &ldquo;message sent&rdquo; confirmations.
            </p>
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
