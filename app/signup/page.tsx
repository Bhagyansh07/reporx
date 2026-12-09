'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { SiteShell } from '../../components/site/SiteShell';
import { api, resolveSupabaseAuth } from '../../lib/api';
import { SITE } from '../../lib/site';

type AuthMeta = {
  provider?: string;
  supabase_url?: string | null;
  supabase_anon_key?: string | null;
  demo_mode?: boolean;
};

export default function SignupPage() {
  const [meta, setMeta] = useState<AuthMeta | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api
      .meta()
      .then((m) => setMeta({ ...(m.auth || {}), demo_mode: m.demo_mode }))
      .catch(() => setMeta(null));
  }, []);

  const supa = resolveSupabaseAuth(meta, meta?.demo_mode ?? true);
  const supabaseReady = supa.configured;
  const demoEnabled = supa.demoMode;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!supabaseReady || !supa.url || !supa.anonKey) {
      setErr(
        demoEnabled
          ? 'Hosted Supabase auth is not configured.'
          : 'Hosted Supabase auth is missing SUPABASE_ANON_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${supa.url}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || data?.error || 'Sign-up failed');
      }
      if (data?.access_token) {
        localStorage.setItem('reporx.token', data.access_token);
        localStorage.removeItem('reporx.active_project_id');
        if (data?.refresh_token) {
          localStorage.setItem('reporx.refresh_token', String(data.refresh_token));
        }
        setMsg('Account created. Opening workspace...');
        window.location.href = SITE.app;
        return;
      }
      setMsg('Account created. Check your email to confirm, then sign in.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_440px] lg:items-start">
          <div className="pt-2">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Create Account
            </p>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Start mapping your codebase
            </h1>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Hosted accounts isolate projects and imports per tenant via PostgreSQL Row-Level Security.
            </p>
            <ul className="mt-7 space-y-2.5 text-xs text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--good)]" />
                <span>GitHub &amp; ZIP repository indexing with automatic secret redaction</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--good)]" />
                <span>Interactive System Map, Code Explorer, and guided fix plans</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--good)]" />
                <span>HTML, JSON, SARIF, and CycloneDX SBOM exports</span>
              </li>
            </ul>
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-main)] p-7 shadow-[var(--shadow-panel)]">
            {supabaseReady ? (
              <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Register with email
                </h2>
                <div className="field">
                  <label className="field-label" htmlFor="signup-email">
                    Email
                  </label>
                  <input
                    id="signup-email"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="signup-password">
                    Password (min 8 chars)
                  </label>
                  <input
                    id="signup-password"
                    className="input"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                {err && <div className="inline-error">{err}</div>}
                {msg && (
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--good-soft)] p-3 text-xs text-[var(--good)]">
                    {msg}
                  </div>
                )}
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button className="btn btn-primary flex-1" type="submit" disabled={busy}>
                    {busy ? 'Creating account...' : 'Create account'}
                  </button>
                  <Link className="btn btn-subtle" href={SITE.login}>
                    Sign in
                  </Link>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--warn)]">
                  {demoEnabled ? 'Hosted Auth Not Configured' : 'Supabase Anon Key Missing'}
                </div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {demoEnabled
                    ? 'Account registration disabled in demo build'
                    : 'Registration awaiting Supabase anon key'}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {demoEnabled
                    ? 'Hosted Supabase authentication is not configured in this environment. Use the demo workspace without registration or request early access.'
                    : 'Demo mode is disabled on this server, and SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) has not been configured yet for browser registration.'}
                </p>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Link className="btn btn-primary flex-1" href={SITE.app}>
                    <span>{demoEnabled ? 'Try demo workspace' : 'Enter with access token'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link className="btn btn-subtle" href={SITE.login}>
                    Sign in
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
