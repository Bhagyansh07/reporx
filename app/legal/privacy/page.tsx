import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Privacy Policy</h1>
        <div className="muted-note"><strong>Deployment-dependent notice.</strong> This page reflects the actual current architecture of this RepoRx deployment. Owner legal/contact details marked as unconfigured require explicit confirmation before broad public SaaS launch.</div>
<h2>Summary</h2>
<p>RepoRx processes account identifiers, project/import metadata, redacted source snapshots, architecture graphs, and security findings needed to operate the workspace. Public hybrid deployments use Supabase Auth and PostgreSQL.</p>
<h2>What data is processed &amp; stored</h2>
<ul><li>Account identifiers (email and tenant UUID managed through Supabase Auth when <code className="mono">DEMO_MODE=false</code>).</li><li>Project records, import manifests, SHA-256 checksums, and extracted files on the backend host temporary storage (with regex secret redaction applied prior to saving).</li><li>Security findings, scan metadata, and audit/proof records.</li><li>HTTP request metadata logs on the backend host (never raw secrets or passwords).</li></ul>
<h2>Deletion &amp; retention</h2>
<p>Deleting a project removes its PostgreSQL records and deletes locally stored extracted snapshot directories under the backend import root. Formal multi-year retention schedules and backup purge windows are deployment-operator decisions and are not pre-certified here.</p>
<h2>AI providers &amp; data egress</h2>
<p>AI review is optional. When configured with local Ollama on the backend host, retrieved code chunks stay local to the host machine without external LLM egress. When a user/operator explicitly configures Gemini, Groq, or OpenRouter keys, only retrieved bounded excerpts are sent to that provider.</p>
<h2>Cookies &amp; browser storage</h2>
<p>Browser <code className="mono">localStorage</code> stores the active session token, optional refresh token, and selected project ID so your workspace persists across reloads. Essential auth tokens are sent only to your configured API origin. No third-party ad trackers are loaded.</p>
<h2>Contact</h2>
<p>Privacy &amp; operator contact: <em>Requires owner configuration (set <code className="mono">NEXT_PUBLIC_PRIVACY_EMAIL</code>)</em>.</p>

      </div></div></div>
    </SiteShell>
  );
}
