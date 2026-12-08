'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SiteShell } from '../../components/site/SiteShell';
import { SITE } from '../../lib/site';
import { api } from '../../lib/api';

type AuthMeta = { provider?: string; supabase_url?: string | null; supabase_anon_key?: string | null; demo_mode?: boolean };

export default function LoginPage() {
  const [meta, setMeta] = useState<AuthMeta | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api.meta().then(m => setMeta((m as any).auth || null)).catch(() => setMeta(null)); }, []);

  const supabaseReady = Boolean(meta?.provider === 'supabase' && meta?.supabase_url && meta?.supabase_anon_key);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setMsg(null);
    if (!supabaseReady) { setErr('Hosted Supabase auth is not configured. Use demo workspace.'); return; }
    setBusy(true);
    try {
      const res = await fetch(`${meta!.supabase_url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: meta!.supabase_anon_key as string },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error_description || data?.msg || data?.error || 'Sign-in failed');
      const token = data?.access_token;
      if (!token) throw new Error('No access token returned by Supabase.');
      localStorage.setItem('reporx.token', token);
      setMsg('Signed in. Opening workspace...');
      window.location.href = SITE.app;
    } catch (e: any) {
      setErr(String(e?.message || e));
    } finally { setBusy(false); }
  }

  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Account</p>
        <h1>Sign in</h1>
        <p>RepoRx supports demo access without credentials. Hosted account sign-in is enabled automatically when Supabase is configured.</p>

        {supabaseReady ? (
          <form onSubmit={onSubmit} className="form-grid" style={{marginTop:20}}>
            <label>Email<input className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
            <label>Password<input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
            {err && <div className="muted-note" style={{borderColor:'rgba(217,95,76,.25)', background:'rgba(217,95,76,.06)', color:'#a94438'}}>{err}</div>}
            {msg && <div className="muted-note">{msg}</div>}
            <div className="hero-actions">
              <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
              <Link className="btn btn-ghost" href={SITE.app}>Use demo workspace</Link>
            </div>
          </form>
        ) : (
          <>
            <div className="muted-note" style={{marginTop:16}}>Hosted Supabase auth is not configured in this environment. This build does not fake authentication. Use the demo workspace to import a project, run real checks, and review evidence.</div>
            <div className="hero-actions" style={{marginTop:20}}>
              <Link className="btn btn-primary" href={SITE.app}>Open demo workspace</Link>
              <Link className="btn btn-ghost" href={SITE.signup}>Create account</Link>
            </div>
          </>
        )}

        <p style={{marginTop:18, fontSize:13, color:'#6b7280'}}>Self-hosted: set <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>, and <code>SUPABASE_JWT_SECRET</code>, then redeploy.</p>
      </div></div></div>
    </SiteShell>
  );
}
