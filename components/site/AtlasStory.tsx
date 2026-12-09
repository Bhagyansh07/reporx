'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, LayoutGroup, motion, useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import { ArrowRight, Braces, Database, FileCode2, Folder, GitBranch, Globe, Server } from 'lucide-react';

const files = [
  { name: 'page.tsx', path: 'app/orders/page.tsx', role: 'Orders page', icon: Globe, line: 18, source: 'const orders = await listOrders();', relation: 'Entry point', detail: 'The page calls the API client before rendering the order history.' },
  { name: 'orders.ts', path: 'lib/orders.ts', role: 'API client', icon: Braces, line: 24, source: 'return fetch("/api/orders");', relation: 'Calls function', detail: 'The client sends the request to the orders endpoint.' },
  { name: 'routes.py', path: 'api/routes/orders.py', role: 'HTTP route', icon: Server, line: 42, source: '@router.get("/api/orders")', relation: 'Matches HTTP route', detail: 'The client’s method and path match the FastAPI route declaration.' },
  { name: 'service.py', path: 'api/services/orders.py', role: 'Order service', icon: GitBranch, line: 31, source: 'return service.list_for_user(user.id)', relation: 'Calls service', detail: 'The handler passes the authenticated user ID to the orders service.' },
  { name: 'order.py', path: 'api/models/order.py', role: 'Data model', icon: Database, line: 12, source: 'select(Order).where(Order.user_id == user_id)', relation: 'Queries model', detail: 'The service queries the Order model with the user ID as its filter.' },
];

const stages = [
  { name: 'Source', description: 'Start with the files that handle an order request.' },
  { name: 'Roles', description: 'Identify the page, client, endpoint, service, and model.' },
  { name: 'Connections', description: 'Follow the request from the page to the data model.' },
  { name: 'Evidence', description: 'Select a node to see the line behind its relationship.' },
];

const positions = [[12, 45], [32, 25], [50, 52], [68, 28], [88, 55]];
const paths = [
  'M120 135 C200 135 232 75 320 75',
  'M320 75 C403 75 420 156 500 156',
  'M500 156 C578 156 601 84 680 84',
  'M680 84 C758 84 790 165 880 165',
];

export function AtlasStory() {
  const scene = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [stage, setStage] = useState(0);
  const [selected, setSelected] = useState(2);
  const [manual, setManual] = useState(false);
  const { scrollYProgress } = useScroll({ target: scene, offset: ['start 85%', 'end 42%'] });

  useMotionValueEvent(scrollYProgress, 'change', (progress) => {
    if (!manual && !reduce) setStage(Math.min(3, Math.floor(progress * 4)));
  });

  function selectStage(index: number) {
    setManual(true);
    setStage(index);
  }

  const file = files[selected];
  const mapped = stage >= 2;

  return (
    <section className="atelier-structure atlas-wrap" id="how-it-works" aria-labelledby="structure-title">
      <div className="atelier-section-intro">
        <h2 id="structure-title">Source to structure.</h2>
        <p>See how a folder of files becomes a map of one request.</p>
      </div>
      <div ref={scene} className="atelier-lab" data-stage={stage}>
        <div className="atelier-lab-bar">
          <div className="atelier-stages" role="group" aria-label="Analysis stages">
            {stages.map((step, index) => (
              <button key={step.name} type="button" aria-pressed={index === stage} onClick={() => selectStage(index)}>
                <span>{String(index + 1).padStart(2, '0')}</span> {step.name}
              </button>
            ))}
          </div>
          <span>Illustrative example</span>
        </div>

        <div className="atelier-lab-caption" aria-live={manual ? 'polite' : 'off'}>{stages[stage].description}</div>

        <div className="atelier-diagram" aria-label={mapped ? 'Architecture graph' : 'Source file list'}>
          {!mapped && <div className="atelier-folder"><Folder size={15} /> orders/</div>}
          <svg className="atelier-connections" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
            <AnimatePresence>
              {mapped && paths.map((path, index) => (
                <motion.path
                  key={path}
                  d={path}
                  data-active={stage === 3 && index === Math.max(0, selected - 1)}
                  initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.62, delay: reduce ? 0 : index * 0.045 }}
                />
              ))}
            </AnimatePresence>
            {stage === 3 && (
              <motion.path
                className="atelier-evidence-lead"
                d={`M ${positions[selected][0] * 10} ${positions[selected][1] * 3} V 298`}
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: reduce ? 0 : 0.45 }}
              />
            )}
            {mapped && stage === 3 && !reduce && (
              <circle key={selected} r="3.5" className="atelier-trace-pulse">
                <animateMotion path={paths[Math.max(0, selected - 1)]} dur="650ms" fill="freeze" />
                <animate attributeName="opacity" values="1;1;0" keyTimes="0;.75;1" dur="650ms" fill="freeze" />
              </circle>
            )}
          </svg>
          <LayoutGroup>
            {files.map(({ name, role, icon: Icon, path }, index) => (
              <motion.button
                key={path}
                type="button"
                layout={reduce ? false : 'position'}
                className="atelier-file"
                data-mapped={mapped}
                aria-pressed={stage === 3 && selected === index}
                onClick={() => { setSelected(index); selectStage(3); }}
                style={{ '--atelier-x': positions[index][0] + '%', '--atelier-y': positions[index][1] + '%', '--atelier-row': index } as CSSProperties}
                transition={{ duration: reduce ? 0 : 0.62, ease: [0.22, 1, 0.36, 1] }}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{mapped ? role : name}</span>
                {stage === 1 && <small>{role}</small>}
              </motion.button>
            ))}
          </LayoutGroup>
        </div>

        <div className="atelier-lab-outcome">
        <AnimatePresence initial={false} mode="wait">
          {stage === 3 ? (
            <motion.div key={file.path} className="atelier-evidence-inline atlas-glass" aria-live="polite"
              initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.21 }}
            >
              <div><span><FileCode2 size={14} /> {file.relation}</span><code>{file.path}:{file.line}</code><p>{file.detail}</p></div>
              <pre><code>{file.source}</code></pre>
            </motion.div>
          ) : (
            <div className="atelier-evidence-next" key="next">
              <button type="button" className="atlas-action atlas-action-text" onClick={() => selectStage(stage + 1)}>{stages[stage + 1].name} <ArrowRight size={15} /></button>
            </div>
          )}
        </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
