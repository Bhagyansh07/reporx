import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Vulnerability Disclosure</h1>
        <div className="muted-note"><strong>Draft / configuration-dependent.</strong> This page is a working template for the RepoRx project. Replace placeholders with real owner/legal/contact details before public production use. No false compliance or certification is claimed.</div>
<p>Please report security issues responsibly. Do not publicly disclose before a fix is available.</p>
<h2>How to report</h2>
<ul>
<li>Use GitHub private/security reporting if enabled: <a href="https://github.com/Bhagyansh07/reporx/security" target="_blank" rel="noreferrer">github.com/Bhagyansh07/reporx/security</a></li>
<li>Security email: <em>Not configured (set NEXT_PUBLIC_SECURITY_EMAIL)</em></li>
</ul>
<h2>Scope</h2>
<p>Reports should include reproduction steps, impact, and affected component. We do not authorize data exfiltration or service disruption.</p>

      </div></div></div>
    </SiteShell>
  );
}
