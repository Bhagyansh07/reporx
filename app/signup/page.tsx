import Link from "next/link";
import { SiteShell } from "../../components/site/SiteShell";
import { SITE } from "../../lib/site";

export default function SignupPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Early access</p>
        <h1>Create an account</h1>
        <p>Hosted accounts are not enabled in this build yet. You can use the demo workspace now, or request early access for hosted onboarding.</p>
        <div className="muted-note">Authentication provider is not configured (no Supabase/Auth keys in this environment). This page intentionally does not pretend signup succeeded.</div>
        <div className="hero-actions" style={{marginTop:20}}>
          <Link className="btn btn-primary" href={SITE.beta}>Request early access</Link>
          <Link className="btn btn-ghost" href={SITE.app}>Try demo workspace</Link>
        </div>
      </div></div></div>
    </SiteShell>
  );
}
