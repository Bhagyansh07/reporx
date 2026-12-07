import { SiteShell } from "../../components/site/SiteShell";

const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
const securityEmail = process.env.NEXT_PUBLIC_SECURITY_EMAIL || "";

export default function ContactPage() {
  return (
    <SiteShell>
      <div className="page-wrap"><div className="site-wrap"><div className="glass-panel page-card">
        <p className="eyebrow">Contact</p>
        <h1>Contact RepoRx</h1>
        <p>For project questions, bugs, or early-access requests, use the GitHub repository. Direct contact emails are shown only when configured by the owner.</p>
        <div className="form-grid">
          <div className="muted-note">
            <strong>GitHub:</strong> <a href="https://github.com/Bhagyansh07/reporx" target="_blank" rel="noreferrer">github.com/Bhagyansh07/reporx</a><br/>
            <strong>General contact:</strong> {contactEmail ? <a href={`mailto:${contactEmail}`}>{contactEmail}</a> : "Not configured (set NEXT_PUBLIC_CONTACT_EMAIL)"}<br/>
            <strong>Security report:</strong> {securityEmail ? <a href={`mailto:${securityEmail}`}>{securityEmail}</a> : "Not configured (set NEXT_PUBLIC_SECURITY_EMAIL)"}
          </div>
          <p style={{margin:0,color:'#6b7280',fontSize:14,lineHeight:1.8}}>Message delivery backend is not configured in this build. This avoids fake ?message sent? confirmations. Configure a form endpoint/email provider before enabling submissions.</p>
        </div>
      </div></div></div>
    </SiteShell>
  );
}
