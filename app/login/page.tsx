'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { SiteShell } from '../../components/site/SiteShell';
import { api } from '../../lib/api';
import { SITE } from '../../lib/site';

type AuthMeta = {
  provider?: string;
  supabase_url?: string | null;
  supabase_anon_key?: string | null;
  demo_mode?: boolean;
};

export default function LoginPage() {
  const [meta, setMeta] = useState<AuthMeta | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api
      .meta()
      .then((m) => setMeta((m as { auth?: AuthMeta }).auth || null))
      .catch(() => setMeta(null));
  }, []);

  const supabaseReady = Boolean(
    meta?.provider === 'supabase' && meta?.supabase_url && meta?.supabase_anon_key,
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!supabaseReady) {
      setErr('Hosted Supabase auth is not configured. Use the demo workspace.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${meta!.supabase_url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: meta!.supabase_anon_key as string,
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || data?.error || 'Sign-in failed');
      }
      const token = data?.access_token;
      if (!token) throw new Error('No access token returned by Supabase.');
      localStorage.setItem('reporx.token', token);
      setMsg('Signed in. Opening workspace...');
      window.location.href = SITE.app;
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
          {/* Editorial context */}
          <div className="pt-2">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Authentication
            </p>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
              Sign in to RepoRx
            </h1>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Access your tenant-isolated repositories, System Maps, Code Explorer, and security scan history.
            </p>

            <div className="mt-8 space-y-3 border-t border-[var(--border)] pt-6 text-xs text-[var(--text-secondary)]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--good)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">Zero-key demo mode:</strong> When <code className="mono">DEMO_MODE=true</code>, opening <Link href={SITE.app} className="underline">/app</Link> mints a scoped per-browser workspace token automatically.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <span>
                  <strong className="text-[var(--text-primary)]">Hosted auth:</strong> Enabled automatically when Supabase Auth environment variables are configured on the backend.
                </span>
              </div>
            </div>
          </div>

          {/* Auth form surface */}
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-main)] p-7 shadow-[var(--shadow-panel)]">
            {supabaseReady ? (
              <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Account credentials
                </h2>
                <div className="field">
                  <label className="field-label" htmlFor="login-email">
                    Email
                  </label>
                  <input
                    id="login-email"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="login-password">
                    Password
                  </label>
                  <input
                    id="login-password"
                    className="input"
                    type="password"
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
                    {busy ? 'Signing in...' : 'Sign in'}
                  </button>
                  <Link className="btn btn-subtle" href={SITE.app}>
                    Demo workspace
                  </Link>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--warn)]">
                  Hosted Auth Not Configured
                </div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Continue in Demo Workspace
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Hosted Supabase authentication is not configured in this build. RepoRx never fakes account login—use the demo workspace to import repositories and inspect real static analysis.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Link className="btn btn-primary flex-1" href={SITE.app}>
                    <span>Open demo workspace</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link className="btn btn-subtle" href={SITE.signup}>
                    Sign up info
                  </Link>
                </div>
              </div>
            )}

            <p className="mt-6 border-t border-[var(--border)] pt-4 font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
              Self-hosted Supabase: set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_JWT_SECRET.
            </p>
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
