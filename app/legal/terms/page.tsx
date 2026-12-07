import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Terms of Service</h1>
        <div className="muted-note"><strong>Draft / configuration-dependent.</strong> This page is a working template for the RepoRx project. Replace placeholders with real owner/legal/contact details before public production use. No false compliance or certification is claimed.</div>
<h2>Use of service</h2>
<p>RepoRx is provided for code analysis and engineering workflow support. You are responsible for the code and data you submit and for reviewing results before acting on them.</p>
<h2>No guarantee</h2>
<p>Scan results, AI suggestions, and scores are decision support, not a guarantee of security, correctness, or compliance. Missing scanners are reported as Not Run/Unsupported.</p>
<h2>Acceptable use</h2>
<p>Do not use the service to upload unlawful content, malware, or data you do not have rights to analyze. See the Acceptable Use page.</p>
<h2>Liability</h2>
<p>To the maximum extent permitted by law, the project owner is not liable for indirect or consequential damages. Final legal terms require owner review.</p>

      </div></div></div>
    </SiteShell>
  );
}
