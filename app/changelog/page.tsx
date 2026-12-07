import { SiteShell } from "../../components/site/SiteShell";

const releases = [
  { version: "v0.16.0", date: "2026-12-07", notes: ["Honesty fix: security/proof no longer fake-pass without scan evidence.", "Scan reports local rules ran and external scanners as Not Run when unconfigured.", "UI labels simulated/demo/local-rule evidence.", "Public website + /app workspace routing started."] },
  { version: "v0.15.1", date: "2026-12-05", notes: ["CI container smoke for real image.", "Honest Ollama/LLM status reporting."] },
  { version: "v0.15.0", date: "2026-12-05", notes: ["Demo auth, run history, LLM routing, one-URL UI+API serving, workspace UI."] },
  { version: "v0.14.0", date: "2026-12-05", notes: ["Deploy/demo/edge groundwork, rate limits, admin, seed and smoke scripts."] },
];

export default function ChangelogPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Changelog</p>
        <h1>Changelog</h1>
        <p>Real releases from the project history. Dates reflect recorded project changelog entries.</p>
        <div style={{display:'grid', gap:16, marginTop:20}}>
          {releases.map((r) => (
            <div key={r.version} style={{padding:'16px 0', borderBottom:'1px solid rgba(17,24,39,.08)'}}>
              <p style={{margin:0, fontSize:13, color:'#6b7280'}}>{r.date}</p>
              <h2 style={{margin:'4px 0 10px'}}>{r.version}</h2>
              <ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          ))}
        </div>
      </div></div></div>
    </SiteShell>
  );
}
