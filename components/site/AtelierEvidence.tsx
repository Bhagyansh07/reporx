'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const views = [
  { name: 'Code Explorer', image: '/atlas/source.webp', title: 'Go to the line that explains it.', description: 'Open a node from System Map and see the exact file and line alongside its symbols and references.' },
  { name: 'Security', image: '/atlas/security.webp', title: 'Review findings in context.', description: 'Read reported findings, check scanner status, and keep quarantined imports visible.' },
  { name: 'AI Insights', image: '/atlas/insights.webp', title: 'Read the answer and the evidence.', description: 'Follow citations back to the source. Provider status shows when the result comes from deterministic analysis.' },
];

export function AtelierEvidence() {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const reduce = useReducedMotion();
  const view = views[active];

  return (
    <section id="capabilities" className="atelier-proof" aria-labelledby="atelier-proof-title">
      <div className="atlas-wrap">
        <div className="atelier-section-intro">
          <h2 id="atelier-proof-title">Look into the details.</h2>
          <Link href="/app/" className="atlas-action atlas-action-text">Explore the workspace <ArrowUpRight size={15} /></Link>
        </div>
        <div className="atelier-proof-tabs" role="tablist" aria-label="Workspace views">
          {views.map(({ name }, index) => (
            <button key={name} type="button" role="tab" id={`atelier-view-${index}`} aria-selected={active === index}
              aria-controls="atelier-view-panel" tabIndex={active === index ? 0 : -1}
              ref={(button) => { buttons.current[index] = button; }} onClick={() => setActive(index)}
              onKeyDown={(event) => {
                const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                if (!offset && event.key !== 'Home' && event.key !== 'End') return;
                event.preventDefault();
                const next = offset ? (index + offset + views.length) % views.length : event.key === 'Home' ? 0 : views.length - 1;
                setActive(next);
                buttons.current[next]?.focus();
              }}
            >{name}</button>
          ))}
        </div>
        <div id="atelier-view-panel" role="tabpanel" aria-labelledby={`atelier-view-${active}`}>
          <div className="atelier-proof-copy"><h3>{view.title}</h3><p>{view.description}</p></div>
          <AnimatePresence initial={false} mode="wait">
            <motion.figure key={view.name} className="atelier-proof-figure"
              initial={reduce ? false : { opacity: 0, clipPath: 'inset(0 0 9% 0)' }}
              animate={{ opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={view.image} alt={view.name + ' view from a real FastAPI repository import'} width="1440" height="900" loading="lazy" />
            </motion.figure>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
