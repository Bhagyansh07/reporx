import Link from "next/link";
import { SITE } from "../../lib/site";

const EXPLORER = [
  { label: "Architecture", value: "12 modules mapped", note: "Illustrative sample project", tone: "good" },
  { label: "Security", value: "3 findings", note: "1 high, 2 medium (demo)", tone: "warn" },
  { label: "Dependencies", value: "2 risky packages", note: "Version evidence required", tone: "warn" },
  { label: "Quality", value: "82/100", note: "Based on recorded checks", tone: "good" },
];

const FEATURES = [
  ["Import & index", "Bring a repo by GitHub URL or ZIP. Files are scanned for secrets/taint before use."],
  ["Real scan evidence", "Security checks run as real local rules where available. Missing scanners are shown as Not Run ? never fake Passed."],
  ["Findings with context", "Every issue keeps file/line, rule, severity, and a fix prompt preview."],
  ["Proof & audit trail", "Runs produce an auditable record and evidence-based score. Simulated evidence is labeled."],
  ["Safe demo mode", "Works without API keys. Add Ollama or cloud LLMs later; external AI is optional and consent-gated by design."],
  ["Built to extend", "Architecture supports scanners, merge guard, SBOM, baselines, and runtime tracing as configured capabilities."],
];

const STEPS = [
  ["1. Import", "Add a public GitHub repo or ZIP. RepoRx indexes files and flags risky content."],
  ["2. Analyze", "Generate a spec/plan and run the safety checks available in your environment."],
  ["3. Review evidence", "See findings, proof score, and audit record ? with honest simulated/not-run labels."],
  ["4. Fix & re-check", "Use fix prompts and re-run scans. Only verified results count as passed."],
];

export function Hero() {
  return (
    <section className="site-hero">
      <div className="site-wrap hero-grid">
        <div>
          <p className="eyebrow">AI Engineering Intelligence & Code Review</p>
          <h1>Understand your codebase. <span className="hero-accent">Catch risky changes before they ship.</span></h1>
          <p className="hero-lead">{SITE.description}</p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href={SITE.app}>Open the workspace</Link>
            <a className="btn btn-ghost" href={SITE.github} target="_blank" rel="noreferrer">View on GitHub</a>
          </div>
          <div className="hero-notes">
            <span>Zero-key demo</span><span>Evidence over claims</span><span>Open source</span>
          </div>
        </div>
        <div className="hero-panel glass-panel">
          <div className="hero-panel-head">
            <span className="kicker">Live workspace preview</span>
            <span className="badge tone-good">demo available</span>
          </div>
          <div className="preview-stack">
            <div className="preview-row"><span>Import</span><strong>GitHub / ZIP</strong><span className="badge tone-good">ready</span></div>
            <div className="preview-row"><span>Security scan</span><strong>Local rules + evidence</strong><span className="badge tone-warn">labeled</span></div>
            <div className="preview-row"><span>Proof score</span><strong>Evidence-based</strong><span className="badge tone-accent">auditable</span></div>
            <div className="preview-row"><span>External scanners</span><strong>Semgrep/Trivy/OSV</strong><span className="badge tone-muted">not run until configured</span></div>
          </div>
          <p className="preview-foot">No fake ?Passed?. Missing tools are shown as Not Run/Unsupported.</p>
        </div>
      </div>
    </section>
  );
}

export function ProductExplorer() {
  return (
    <section className="site-section" id="product">
      <div className="site-wrap">
        <div className="section-head">
          <p className="eyebrow">Product explorer</p>
          <h2>See what RepoRx surfaces ? clearly labeled.</h2>
          <p>Sample output below is illustrative/demo-labeled. Real results come from your imported project and configured scanners.</p>
        </div>
        <div className="explorer-grid">
          {EXPLORER.map((card) => (
            <div className="explorer-card glass-panel" key={card.label}>
              <p className="kicker">{card.label}</p>
              <p className="explorer-value">{card.value}</p>
              <p className="explorer-note"><span className={`dot tone-${card.tone}`} aria-hidden="true" />{card.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeatureGrid() {
  return (
    <section className="site-section muted">
      <div className="site-wrap">
        <div className="section-head">
          <p className="eyebrow">Capabilities</p>
          <h2>Built for real engineering review, not demo theater.</h2>
        </div>
        <div className="feature-grid">
          {FEATURES.map(([title, body]) => (
            <div className="feature-card" key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section className="site-section" id="how-it-works">
      <div className="site-wrap">
        <div className="section-head">
          <p className="eyebrow">How it works</p>
          <h2>From import to evidence-backed report.</h2>
        </div>
        <div className="steps-grid">
          {STEPS.map(([title, body]) => (
            <div className="step-card glass-panel" key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TrustSection() {
  return (
    <section className="site-section muted" id="trust">
      <div className="site-wrap trust-grid">
        <div>
          <p className="eyebrow">Trust & honesty</p>
          <h2>Evidence-first by design.</h2>
          <p className="hero-lead">RepoRx separates real scan results, demo/simulated evidence, and unavailable tools. It never reports a scanner as passed when it did not run.</p>
        </div>
        <div className="trust-list glass-panel">
          <div className="trust-item"><span className="badge tone-good">Real</span><p>Import indexing, local rule checks, audit records, and stored evidence are real.</p></div>
          <div className="trust-item"><span className="badge tone-warn">Labeled</span><p>Demo/placeholder evidence is explicitly labeled as simulated.</p></div>
          <div className="trust-item"><span className="badge tone-muted">Not run</span><p>External scanners or runtime tracing show Not Run/Unsupported until configured.</p></div>
          <div className="trust-item"><span className="badge tone-accent">Consent</span><p>External AI providers are optional. No keys required for the demo flow.</p></div>
        </div>
      </div>
    </section>
  );
}

export function CtaSection() {
  return (
    <section className="site-section">
      <div className="site-wrap cta-panel glass-panel">
        <div>
          <p className="eyebrow">Ready to try it?</p>
          <h2>Run the demo workspace in one click.</h2>
          <p>No setup, no API key. Import a project and see the evidence trail.</p>
        </div>
        <div className="hero-actions">
          <Link className="btn btn-primary" href={SITE.app}>Open workspace</Link>
          <Link className="btn btn-ghost" href={SITE.beta}>Join early access</Link>
        </div>
      </div>
    </section>
  );
}
