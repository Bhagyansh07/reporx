'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { SiteShell } from '../../components/site/SiteShell';
import { api, resolveSupabaseAuth } from '../../lib/api';
import { SITE } from '../../lib/site';
import type { SessionUser } from '../../lib/types';

type AuthMeta = {
  provider?: string;
  supabase_url?: string | null;
  supabase_anon_key?: string | null;
  demo_mode?: boolean;
};

export default function LoginPage() {
  const [meta, setMeta] = useState<AuthMeta | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [recoverMode, setRecoverMode] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api
      .meta()
      .then((m) => setMeta({ ...(m.auth || {}), demo_mode: m.demo_mode }))
      .catch(() => setMeta(null));

    if (typeof window !== 'undefined' && window.location.hash.includes('access_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashToken = hashParams.get('access_token');
      const hashRefresh = hashParams.get('refresh_token');
      const hashType = hashParams.get('type');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (hashToken && hashType === 'recovery') {
        setRecoveryToken(hashToken);
        if (hashRefresh) window.localStorage.setItem('reporx.refresh_token', hashRefresh);
        setMsg('Enter a new password to complete recovery.');
        return;
      }
      if (hashToken) {
        window.localStorage.setItem('reporx.token', hashToken);
        window.localStorage.removeItem('reporx.active_project_id');
        if (hashRefresh) window.localStorage.setItem('reporx.refresh_token', hashRefresh);
        window.location.href = SITE.app;
        return;
      }
    }

    try {
      const existingToken = window.localStorage.getItem('reporx.token');
      if (existingToken) {
        api
          .me(existingToken)
          .then(setSessionUser)
          .catch(() => setSessionUser(null));
      }
    } catch {
      // Ignore storage access errors.
    }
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
          ? 'Hosted Supabase auth is not configured. Use the demo workspace.'
          : 'Hosted Supabase auth is missing SUPABASE_ANON_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${supa.url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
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
      localStorage.removeItem('reporx.active_project_id');
      if (data?.refresh_token) {
        localStorage.setItem('reporx.refresh_token', String(data.refresh_token));
      } else {
        localStorage.removeItem('reporx.refresh_token');
      }
      setMsg('Signed in. Opening workspace...');
      window.location.href = SITE.app;
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onRecover(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!supabaseReady || !supa.url || !supa.anonKey) return;
    setBusy(true);
    try {
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/login/` : undefined;
      const res = await fetch(`${supa.url}/auth/v1/recover`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
        },
        body: JSON.stringify({ email, ...(redirectTo ? { redirect_to: redirectTo } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || data?.error || 'Recovery request failed');
      }
      setMsg('If an account exists for that email, a password reset link has been sent.');
      setRecoverMode(false);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!supabaseReady || !supa.url || !supa.anonKey || !recoveryToken) return;
    setBusy(true);
    try {
      const res = await fetch(`${supa.url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          apikey: supa.anonKey,
          Authorization: `Bearer ${recoveryToken}`,
        },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || data?.error || 'Password update failed');
      }
      window.localStorage.setItem('reporx.token', recoveryToken);
      window.localStorage.removeItem('reporx.active_project_id');
      setRecoveryToken(null);
      setNewPassword('');
      setMsg('Password updated. Opening workspace...');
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
            {sessionUser && (
              <div className="mb-5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-xs">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--good)]">
                  Active session ({sessionUser.demo ? 'demo' : 'authenticated'})
                </div>
                <div className="mt-1 font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {sessionUser.email}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link className="btn btn-primary btn-sm" href={SITE.app}>
                    Open workspace
                  </Link>
                  <button
                    type="button"
                    className="btn btn-subtle btn-sm"
                    onClick={() => {
                      const existingToken = window.localStorage.getItem('reporx.token');
                      if (supabaseReady && supa.url && supa.anonKey && existingToken) {
                        void fetch(`${supa.url}/auth/v1/logout`, {
                          method: 'POST',
                          headers: {
                            Authorization: `Bearer ${existingToken}`,
                            apikey: supa.anonKey,
                          },
                        }).catch(() => {});
                      }
                      window.localStorage.removeItem('reporx.token');
                      window.localStorage.removeItem('reporx.refresh_token');
                      window.localStorage.removeItem('reporx.active_project_id');
                      setSessionUser(null);
                      setMsg('Signed out.');
                    }}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            )}

            {supabaseReady && recoveryToken ? (
              <form onSubmit={(e) => void onUpdatePassword(e)} className="space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Set new password
                </h2>
                <div className="field">
                  <label className="field-label" htmlFor="recovery-password">
                    New password (min 8 chars)
                  </label>
                  <input
                    id="recovery-password"
                    className="input"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                {err && <div className="inline-error">{err}</div>}
                {msg && (
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--good-soft)] p-3 text-xs text-[var(--good)]">
                    {msg}
                  </div>
                )}
                <button className="btn btn-primary w-full" type="submit" disabled={busy}>
                  {busy ? 'Updating password...' : 'Update password'}
                </button>
              </form>
            ) : supabaseReady && recoverMode ? (
              <form onSubmit={(e) => void onRecover(e)} className="space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Reset password
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Enter your account email to receive a password recovery link.
                </p>
                <div className="field">
                  <label className="field-label" htmlFor="recover-email">
                    Email
                  </label>
                  <input
                    id="recover-email"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                {err && <div className="inline-error">{err}</div>}
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button className="btn btn-primary flex-1" type="submit" disabled={busy}>
                    {busy ? 'Sending reset link...' : 'Send reset link'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-subtle"
                    onClick={() => {
                      setRecoverMode(false);
                      setErr(null);
                    }}
                  >
                    Back
                  </button>
                </div>
              </form>
            ) : supabaseReady ? (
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
                  <div className="flex items-center justify-between gap-2">
                    <label className="field-label" htmlFor="login-password">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRecoverMode(true);
                        setErr(null);
                        setMsg(null);
                      }}
                      className="text-[11px] text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
                    >
                      Forgot password?
                    </button>
                  </div>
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
                  <Link className="btn btn-subtle" href={demoEnabled ? SITE.app : SITE.signup}>
                    {demoEnabled ? 'Demo workspace' : 'Create account'}
                  </Link>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--warn)]">
                  {demoEnabled ? 'Hosted Auth Not Configured' : 'Supabase Anon Key Missing'}
                </div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {demoEnabled ? 'Continue in Demo Workspace' : 'Email sign-in awaiting anon key'}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {demoEnabled
                    ? 'Hosted Supabase authentication is not configured in this build. RepoRx never fakes account login—use the demo workspace to import repositories and inspect real static analysis.'
                    : 'Demo mode is disabled on this server, and SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) has not been configured yet for browser email authentication.'}
                </p>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Link className="btn btn-primary flex-1" href={SITE.app}>
                    <span>{demoEnabled ? 'Open demo workspace' : 'Enter with access token'}</span>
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
