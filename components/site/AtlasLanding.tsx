import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react';
import { AtelierReveal } from './AtelierReveal';
import { AtelierEvidence } from './AtelierEvidence';
import { AtlasStory } from './AtlasStory';

export function AtlasLanding() {
  return (
    <div className="atlas-landing">
      <AtelierReveal>
        <section className="atelier-hero atlas-wrap" aria-labelledby="atlas-title">
          <div className="atelier-intro">
            <h1 id="atlas-title">Understand the architecture<br className="atelier-desktop-break" /> behind your code.</h1>
            <p>Turn complex repositories into interactive system maps. Trace relationships, inspect real source evidence, and see how your software fits together.</p>
            <div className="atelier-actions">
              <Link className="atlas-action atlas-action-primary" href="/app/">Analyze a repository <ArrowRight size={16} /></Link>
              <a className="atlas-action atlas-action-text" href="#how-it-works">See how it works <ArrowDown size={15} /></a>
            </div>
          </div>

          <figure id="product" className="atelier-product atelier-reveal-stage">
            <div className="atelier-product-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/atlas/workspace.webp" alt="RepoRx mapping dependencies in the FastAPI RealWorld codebase, with the evidence inspector open on a migration function" width="1440" height="900" fetchPriority="high" />
            </div>
            <figcaption>
              <span>System Map</span>
              <span>FastAPI RealWorld · repository analysis</span>
            </figcaption>
          </figure>
        </section>
      </AtelierReveal>

      <AtlasStory />
      <AtelierEvidence />

      <section className="atelier-close atlas-wrap" aria-labelledby="atelier-close-title">
        <div>
          <h2 id="atelier-close-title">Start with a repository.</h2>
          <p>Import from GitHub or upload a ZIP to explore your architecture.</p>
        </div>
        <Link className="atlas-action atlas-action-primary" href="/app/">Open workspace <ArrowUpRight size={16} /></Link>
      </section>
    </div>
  );
}
