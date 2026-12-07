import { SiteShell } from "../../../components/site/SiteShell";

export default function Page() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Legal</p>
        <h1>Subprocessors</h1>
        <div className="muted-note"><strong>Draft / configuration-dependent.</strong> This page is a working template for the RepoRx project. Replace placeholders with real owner/legal/contact details before public production use. No false compliance or certification is claimed.</div>
<p>This page lists subprocessors only when configured. In demo/local mode, no external subprocessors are required.</p>
<ul>
<li><strong>Hosting:</strong> Not configured (e.g., Render) ? configure before production.</li>
<li><strong>Database/Auth:</strong> Not configured (e.g., Supabase) ? configure before production.</li>
<li><strong>AI providers:</strong> Optional/user-configured (Ollama local, Gemini, Groq, OpenRouter) ? off by default.</li>
<li><strong>Email:</strong> Not configured.</li>
<li><strong>Analytics:</strong> None enabled by default.</li>
</ul>

      </div></div></div>
    </SiteShell>
  );
}
