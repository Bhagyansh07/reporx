'use client';

import { useRef, useState } from 'react';
import { useMotionValueEvent, useReducedMotion, useScroll, useTransform, motion } from 'motion/react';

const scenes = [
  { title: 'Unstructured', line: 'A tree gives you names and folders. Two files can be neighbors and never call each other.' },
  { title: 'Indexed', line: 'Source analysis identifies the components, imports, endpoints, and models that make up the system.' },
  { title: 'Connected', line: 'Solid routes show relationships resolved from source. Dashed routes show inferred relationships.' },
  { title: 'Explainable', line: 'Follow a relationship to the file and line that explain how the pieces fit together.' },
] as const;

const files = ['app/orders/page.tsx', 'lib/orders.ts', 'api/routes/orders.py', 'api/services/orders.py', 'api/models/order.py', 'api/auth.py', 'settings.py', 'tests/test_orders.py'];

function StoryFigure({ stage }: { stage: number }) {
  if (stage === 0) {
    return (
      <div className="atlas-story-files">
        {files.map((file, i) => <div key={file}><span>{String(i + 1).padStart(2, '0')}</span><code>{file}</code></div>)}
      </div>
    );
  }

  return (
    <div className="atlas-story-diagram" data-stage={stage}>
      <svg viewBox="0 0 500 220" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 105 47 H 250 V 103 H 395 M 395 103 V 178 H 250" />
        <path className="atlas-story-inferred" d="M 95 178 H 250" />
      </svg>
      <span className="atlas-story-module atlas-story-ui">Page</span>
      <span className="atlas-story-module atlas-story-http">HTTP route</span>
      <span className="atlas-story-module atlas-story-db">Data model</span>
      <span className="atlas-story-module atlas-story-ext">Auth module</span>
      {stage === 2 && <div className="atlas-story-legend"><span>Observed</span><span>Inferred</span></div>}
      {stage === 3 && <div className="atlas-story-callout"><strong>Route declaration</strong><code>api/routes/orders.py:42</code></div>}
    </div>
  );
}

export function AtlasStory() {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: track, offset: ['start 30%', 'end 70%'] });
  const reveal = useTransform(scrollYProgress, [0, 0.08, 0.95, 1], [0.97, 1, 1, 0.97]);

  useMotionValueEvent(scrollYProgress, 'change', (progress) => {
    setActive(Math.min(scenes.length - 1, Math.floor(progress * scenes.length)));
  });

  return (
    <section className="atlas-section atlas-story" id="how-it-works" aria-labelledby="story-title">
      <div className="atlas-section-heading">
        <span className="atlas-kicker">Source analysis</span>
        <h2 id="story-title">From repository<br />to understanding.</h2>
      </div>
      <div className="atlas-story-track" ref={track}>
        <ol className="atlas-story-steps">
          {scenes.map((scene, i) => (
            <li key={scene.title} data-active={i === active}>
              <span className="atlas-kicker">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3>{scene.title}</h3>
                <p>{scene.line}</p>
              </div>
              <div className="atlas-story-inline">
                <StoryFigure stage={i} />
              </div>
            </li>
          ))}
        </ol>
        {!reduced && (
          <div className="atlas-story-sticky" aria-hidden="true">
            <motion.div className="atlas-story-plate" style={{ scale: reveal }}>
              <div className="atlas-story-plate-heading"><span>Repository anatomy</span><span>Illustrative example</span></div>
              <motion.div key={active} initial={{ opacity: 0.65, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
                <StoryFigure stage={active} />
              </motion.div>
            </motion.div>
          </div>
        )}
      </div>
    </section>
  );
}
