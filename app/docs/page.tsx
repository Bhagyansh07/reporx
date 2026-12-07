import Link from "next/link";
import { SiteShell } from "../../components/site/SiteShell";

export default function DocsPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Docs</p>
        <h1>Documentation</h1>
        <p>RepoRx is an evidence-first engineering workspace. This page summarizes how to run and evaluate it honestly.</p>
        <h2>Quick start (local)</h2>
        <ul>
          <li>Run the full stack: <code>docker compose up --build</code> (UI + API at <code>http://localhost:8000</code>).</li>
          <li>Or dev mode: run FastAPI from <code>backend/</code> and Next.js from repo root.</li>
          <li>Demo mode works without API keys.</li>
        </ul>
        <h2>Core flow</h2>
        <ul>
          <li>Create/select a project in <Link href="/app/">/app</Link>.</li>
          <li>Import a GitHub repo or ZIP.</li>
          <li>Generate a plan/spec, run a build, run a security scan.</li>
          <li>Review findings, proof score, and audit record. Simulated/not-run evidence is labeled.</li>
        </ul>
        <h2>Honest capability status</h2>
        <ul>
          <li><strong>Real now:</strong> import/indexing, local SAST rules, import secret/taint findings, audit chain, evidence-based proof scoring, demo auth, run history.</li>
          <li><strong>Config required:</strong> Semgrep/Gitleaks/Trivy/OSV binaries, cloud LLM keys, Supabase/Auth, GitHub App/OAuth, email delivery, Render deploy.</li>
          <li><strong>Not faked:</strong> missing scanners/runtime traces are shown as Not Run/Unsupported.</li>
        </ul>
        <h2>Source</h2>
        <p><a href="https://github.com/Bhagyansh07/reporx" target="_blank" rel="noreferrer">GitHub repository</a> ? <Link href="/changelog/">Changelog</Link> ? <Link href="/legal/disclosure/">Vulnerability disclosure</Link></p>
      </div></div></div>
    </SiteShell>
  );
}
