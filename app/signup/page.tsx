'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SiteShell } from '../../components/site/SiteShell';
import { SITE } from '../../lib/site';
import { api } from '../../lib/api';

type AuthMeta = { provider?: string; supabase_url?: string | null; supabase_anon_key?: string | null; demo_mode?: boolean };

export default function SignupPage() {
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
    if (!supabaseReady) { setErr('Hosted Supabase auth is not configured.'); return; }
    setBusy(true);
    try {
      const res = await fetch(`${meta!.supabase_url}/auth/v1/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: meta!.supabase_anon_key as string },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error_description || data?.msg || data?.error || 'Sign-up failed');
      if (data?.access_token) {
        localStorage.setItem('reporx.token', data.access_token);
        setMsg('Account created. Opening workspace...');
        window.location.href = SITE.app;
        return;
      }
      setMsg('Account created. Check your email to confirm, then sign in.');
    } catch (e: any) {
      setErr(String(e?.message || e));
    } finally { setBusy(false); }
  }

  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Account</p>
        <h1>Create an account</h1>
        <p>Hosted accounts are enabled when Supabase Auth is configured. Otherwise, use demo mode.</p>

        {supabaseReady ? (
          <form onSubmit={onSubmit} className="form-grid" style={{marginTop:20}}>
            <label>Email<input className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
            <label>Password<input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={8} required /></label>
            {err && <div className="muted-note" style={{borderColor:'rgba(217,95,76,.25)', background:'rgba(217,95,76,.06)', color:'#a94438'}}>{err}</div>}
            {msg && <div className="muted-note">{msg}</div>}
            <div className="hero-actions">
              <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button>
              <Link className="btn btn-ghost" href={SITE.login}>Sign in</Link>
            </div>
          </form>
        ) : (
          <>
            <div className="muted-note" style={{marginTop:16}}>Hosted Supabase auth is not configured in this build. This page intentionally does not pretend signup succeeded.</div>
            <div className="hero-actions" style={{marginTop:20}}>
              <Link className="btn btn-primary" href={SITE.app}>Try demo workspace</Link>
              <Link className="btn btn-ghost" href={SITE.beta}>Request early access</Link>
            </div>
          </>
        )}

        <p style={{marginTop:18, fontSize:13, color:'#6b7280'}}>Self-hosted: configure Supabase env vars and set <code>DEMO_MODE=false</code> only after auth is verified.</p>
      </div></div></div>
    </SiteShell>
  );
}
