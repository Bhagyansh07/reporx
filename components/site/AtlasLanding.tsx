import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, FileCode2, GitPullRequest, Network, ScanLine } from 'lucide-react';
import { AtlasStory } from './AtlasStory';
import { SystemTrace } from './SystemTrace';

const workflows = [
  { icon: GitPullRequest, title: 'Review a change', detail: 'Follow affected dependencies before you approve a diff.' },
  { icon: Network, title: 'Join a codebase', detail: 'Start with the route you own and explore its neighbors.' },
  { icon: FileCode2, title: 'Inspect architecture', detail: 'Check how calls cross layers and open the files behind them.' },
  { icon: ScanLine, title: 'Triage security findings', detail: 'Review the reported file and see which scanners ran.' },
];

export function AtlasLanding() {
  return (
    <div className="atlas-landing">
      <section className="atlas-hero atlas-wrap" aria-labelledby="atlas-title">
        <div className="atlas-hero-copy">
          <span className="atlas-kicker atlas-hero-kicker"><i /> RepoRx / The Code Atlas</span>
          <h1 id="atlas-title">Every codebase has a <em>hidden map.</em></h1>
          <p>Import a repository. Reveal its architecture. Follow every connection back to the source.</p>
          <div className="atlas-hero-actions">
            <Link className="atlas-action atlas-action-primary" href="/app/">Map your repository <ArrowUpRight size={17} /></Link>
            <a className="atlas-action atlas-action-link" href="#system-trace">Explore an example <ArrowDownRight size={17} /></a>
          </div>
        </div>
        <SystemTrace />
      </section>

      <section className="atlas-section atlas-problem" aria-labelledby="problem-title">
        <span className="atlas-kicker">Files &amp; relationships</span>
        <div>
          <h2 id="problem-title">A file tree gives you paths.<br />A system map shows who calls whom.</h2>
          <p>Start from a route, symbol, or module. See what it depends on, what depends on it, and where each connection comes from.</p>
        </div>
        <div className="atlas-problem-key">
          <span><FileCode2 size={17} /> Locate a file</span>
          <ArrowRight size={15} aria-hidden="true" />
          <span><Network size={17} /> Follow a relationship</span>
        </div>
      </section>

      <AtlasStory />

      <section className="atlas-product" id="product" aria-labelledby="product-title">
        <div className="atlas-wrap">
          <div className="atlas-product-heading">
            <div><span className="atlas-kicker">Inside the Atlas</span><h2 id="product-title">Explore the live graph.</h2></div>
            <Link className="atlas-action atlas-action-outline" href="/app/">Open workspace <ArrowUpRight size={17} /></Link>
          </div>
          <figure className="atlas-product-figure">
            {/* The capture is from a real import in the Code Atlas workspace. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/atlas/workspace.webp" alt="RepoRx System Map with connected source modules and the evidence inspector open" width="1440" height="900" loading="lazy" decoding="async" />
            <figcaption><span>System Map · FastAPI RealWorld example</span><span>Open a node to inspect its source</span></figcaption>
          </figure>
        </div>
      </section>

      <section className="atlas-section atlas-proof" id="capabilities" aria-labelledby="proof-title">
        <div className="atlas-section-heading"><span className="atlas-kicker">Evidence &amp; review</span><h2 id="proof-title">Proof is in the source.</h2></div>
        <dl>
          <div><dt>Graph evidence</dt><dd>Inspect the relationship type, confidence, and file behind a link. Inferred connections are labeled in the map.</dd></div>
          <div><dt>Scanner status</dt><dd>See which checks ran, which were skipped, and which findings need review.</dd></div>
          <div>
            <dt>AI with receipts</dt>
            <dd>
              <p>Open a citation at its source line. Insights show whether the response came from live inference or deterministic analysis.</p>
              <aside className="atlas-proof-citation" aria-label="Citation from a real fallback response">
                <span>FastAPI RealWorld example · Fallback result</span>
                <a href="https://github.com/nsidnev/fastapi-realworld-example-app/blob/029eb7781c60d5f563ee8990a0cbfb79b244538c/app/db/migrations/versions/fdf8821871d7_main_tables.py#L99">
                  <FileCode2 size={15} /> <code>fdf8821871d7_main_tables.py:99</code> <ArrowUpRight size={15} />
                </a>
              </aside>
            </dd>
          </div>
        </dl>
        <Link className="atlas-action atlas-action-link" href="/docs/">Read the documentation <ArrowUpRight size={16} /></Link>
      </section>

      <section className="atlas-section atlas-workflows" aria-labelledby="workflow-title">
        <div className="atlas-section-heading"><span className="atlas-kicker">Engineering workflows</span><h2 id="workflow-title">Start where the work is.</h2></div>
        <ul>
          {workflows.map(({ icon: Icon, title, detail }) => (
            <li key={title}><Icon size={20} /><h3>{title}</h3><p>{detail}</p></li>
          ))}
        </ul>
      </section>

      <section className="atlas-close">
        <div className="atlas-wrap">
          <h2>Understand the system before you change it.</h2>
          <Link className="atlas-action atlas-action-primary" href="/app/">Map your repository <ArrowUpRight size={17} /></Link>
        </div>
      </section>
    </div>
  );
}
