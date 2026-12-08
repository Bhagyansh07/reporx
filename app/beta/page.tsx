'use client';

import { SiteShell } from '../../components/site/SiteShell';

export default function BetaPage() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-[1040px] px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_460px]">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Early Access
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Hosted Onboarding &amp; Early Access
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              RepoRx is actively evolving. You can run the full stack locally today, or register interest once hosted email onboarding is enabled.
            </p>
            <div className="mt-6 rounded-[8px] border border-[var(--border)] bg-[var(--surface-main)] p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              Email delivery is not configured in this environment, so submissions are intentionally disabled rather than posting to a fake endpoint.
            </div>
          </div>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="space-y-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-main)] p-6 shadow-[var(--shadow-panel)]"
          >
            <div className="field">
              <label className="field-label" htmlFor="beta-name">
                Name
              </label>
              <input id="beta-name" className="input" placeholder="Your name" />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="beta-email">
                Work email
              </label>
              <input id="beta-email" className="input" type="email" placeholder="you@company.com" />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="beta-usecase">
                Primary use case
              </label>
              <select id="beta-usecase" className="input">
                <option>Architecture mapping for my codebase</option>
                <option>Team onboarding &amp; code review</option>
                <option>Security &amp; PR Merge Guard</option>
                <option>Self-hosted deployment</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="beta-note">
                Notes
              </label>
              <textarea id="beta-note" className="textarea" placeholder="Repository stack or context" />
            </div>
            <button
              className="btn btn-primary w-full"
              type="button"
              disabled
              title="Configure contact/email provider to enable submissions"
            >
              Submission endpoint not configured
            </button>
            <p className="text-center text-xs text-[var(--text-muted)]">
              Alternative: open an issue at{' '}
              <a
                href="https://github.com/Bhagyansh07/reporx"
                target="_blank"
                rel="noreferrer"
                className="underline text-[var(--text-primary)]"
              >
                github.com/Bhagyansh07/reporx
              </a>
            </p>
          </form>
        </div>
      </div>
    </SiteShell>
  );
}
