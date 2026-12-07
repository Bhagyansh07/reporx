import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Privacy Policy</h1>
        <div className="muted-note"><strong>Draft / configuration-dependent.</strong> This page is a working template for the RepoRx project. Replace placeholders with real owner/legal/contact details before public production use. No false compliance or certification is claimed.</div>
<h2>Summary</h2>
<p>RepoRx processes account and project data needed to provide the service (e.g., imported code metadata, scan results, run/audit records). This deployment may run in demo mode without external accounts.</p>
<h2>Data we may process</h2>
<ul><li>Account identifiers (when auth is configured).</li><li>Project/import metadata and files you submit for analysis.</li><li>Scan findings, run logs, and audit/proof records.</li><li>Basic technical logs for reliability and security.</li></ul>
<h2>AI providers</h2>
<p>External AI is optional. If enabled by configuration and user action, code/context sent to providers should be minimized and consent-gated. Demo mode does not require cloud AI keys.</p>
<h2>Cookies</h2>
<p>Essential session cookies may be used for authentication. No non-essential analytics are enabled by default.</p>
<h2>Contact</h2>
<p>Privacy contact: <em>Not configured (set NEXT_PUBLIC_PRIVACY_EMAIL)</em>.</p>

      </div></div></div>
    </SiteShell>
  );
}
