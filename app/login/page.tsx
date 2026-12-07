import Link from "next/link";
import { SiteShell } from "../../components/site/SiteShell";
import { SITE } from "../../lib/site";

export default function LoginPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Account</p>
        <h1>Log in</h1>
        <p>RepoRx currently supports demo access without credentials. Full account authentication (Supabase/OAuth) is planned and will be enabled when credentials are configured.</p>
        <div className="muted-note">No fake login is performed. For now, use the demo workspace ? it creates a local demo session and lets you import projects, run checks, and view evidence.</div>
        <div className="hero-actions" style={{marginTop:20}}>
          <Link className="btn btn-primary" href={SITE.app}>Open demo workspace</Link>
          <Link className="btn btn-ghost" href={SITE.signup}>Create account (early access)</Link>
        </div>
      </div></div></div>
    </SiteShell>
  );
}
