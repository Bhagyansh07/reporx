'use client';

import { SiteShell } from "../../components/site/SiteShell";

export default function BetaPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Beta / Early Access</p>
        <h1>Get early access</h1>
        <p>RepoRx is in active development. Request access and we&apos;ll share setup instructions when hosted onboarding is ready.</p>
        <div className="muted-note">Email delivery is not configured in this environment, so this form does not send data to a fake endpoint. Use the GitHub repo/contact details below, or configure `CONTACT_FORM_ENDPOINT` / email provider before enabling submissions.</div>
        <form className="form-grid" onSubmit={(e) => e.preventDefault()}>
          <label>Name<input name="name" placeholder="Your name" /></label>
          <label>Work email<input name="email" type="email" placeholder="you@company.com" /></label>
          <label>What do you want to analyze?<select name="usecase"><option>My own repo</option><option>Team code review</option><option>Security/quality audit</option><option>College/demo evaluation</option></select></label>
          <label>Note<textarea name="note" placeholder="Optional context" /></label>
          <button className="btn btn-primary" type="button" disabled title="Configure contact/email endpoint to enable">Submission not configured</button>
          <p style={{margin:0,color:'#6b7280',fontSize:13}}>Alternative: open an issue at <a href="https://github.com/Bhagyansh07/reporx" target="_blank" rel="noreferrer">github.com/Bhagyansh07/reporx</a>.</p>
        </form>
      </div></div></div>
    </SiteShell>
  );
}
