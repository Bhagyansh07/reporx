import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Acceptable Use Policy</h1>
        <div className="muted-note"><strong>Draft / configuration-dependent.</strong> This page is a working template for the RepoRx project. Replace placeholders with real owner/legal/contact details before public production use. No false compliance or certification is claimed.</div>
<p>You may not use RepoRx to:</p>
<ul><li>Upload or analyze data you have no legal right to process.</li><li>Distribute malware or attempt to exploit the service.</li><li>Probe or disrupt infrastructure without authorization.</li><li>Misrepresent scan output as certified/compliant security assurance.</li></ul>
<p>We may suspend access for abuse where a hosted service is operated.</p>

      </div></div></div>
    </SiteShell>
  );
}
