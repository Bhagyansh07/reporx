'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Braces, Database, FileCode2, GitBranch, Globe, Server } from 'lucide-react';
import { useReducedMotion } from 'motion/react';

const steps = [
  {
    label: 'Order history', layer: 'Frontend', icon: Globe, path: 'app/orders/page.tsx', line: 18,
    relation: 'Entry point', source: 'const orders = await listOrders();',
    explanation: 'The order history page calls the API client before rendering the order list.',
    x: 5, y: 8,
  },
  {
    label: 'listOrders()', layer: 'API client', icon: Braces, path: 'lib/orders.ts', line: 24,
    relation: 'Calls function', source: 'return fetch("/api/orders");',
    explanation: 'The shared client translates the page request into a GET request.',
    x: 55, y: 25,
  },
  {
    label: 'GET /api/orders', layer: 'HTTP route', icon: Server, path: 'api/routes/orders.py', line: 42,
    relation: 'Matches HTTP route', source: '@router.get("/api/orders")',
    explanation: 'The client’s HTTP method and path match this FastAPI handler.',
    x: 5, y: 42,
  },
  {
    label: 'OrderService.list', layer: 'Service', icon: GitBranch, path: 'api/services/orders.py', line: 31,
    relation: 'Calls service', source: 'return service.list_for_user(user.id)',
    explanation: 'The handler passes the authenticated user ID to the orders service.',
    x: 55, y: 59,
  },
  {
    label: 'Order', layer: 'Data model', icon: Database, path: 'api/models/order.py', line: 12,
    relation: 'Queries model', source: 'select(Order).where(Order.user_id == user_id)',
    explanation: 'The service loads records through the Order model and scopes them to the user.',
    x: 5, y: 76,
  },
] as const;

const routePaths = [
  'M 245 63 H 270 Q 287 63 287 79 V 111 Q 287 126 304 126 H 330',
  'M 330 126 H 304 Q 287 126 287 142 V 174 Q 287 189 270 189 H 245',
  'M 245 189 H 270 Q 287 189 287 205 V 237 Q 287 252 304 252 H 330',
  'M 330 252 H 304 Q 287 252 287 268 V 300 Q 287 315 270 315 H 245',
];

export function SystemTrace() {
  const [{ index, run }, setSelection] = useState({ index: 2, run: 0 });
  const reducedMotion = useReducedMotion();
  const step = steps[index];

  function select(next: number) {
    setSelection((current) => ({ index: (next + steps.length) % steps.length, run: current.run + 1 }));
  }

  const pulse = index > 0 ? index - 1 : 0;

  return (
    <section className="atlas-trace" id="system-trace" aria-labelledby="trace-title">
      <header className="atlas-trace-bar">
        <h2 id="trace-title"><GitBranch size={15} /> The System Trace</h2>
        <span>Illustrative example</span>
      </header>
      <div className="atlas-trace-body">
        <div className="atlas-trace-index" aria-hidden="true">
          <p>Source index</p>
          <span className="atlas-index-root">orders-demo/</span>
          {steps.map((item, i) => (
            <span key={item.path} data-active={i === index}>
              {item.path.split('/').at(-1)}
            </span>
          ))}
          <span>schema.sql</span>
        </div>
        <div className="atlas-plot" role="group" aria-label="Request path">
          <svg viewBox="0 0 600 370" preserveAspectRatio="none" aria-hidden="true" className="atlas-plot-lines">
            <defs>
              <marker id="atlas-trace-arrow" markerWidth="6" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M 0 0 L 6 3.5 L 0 7" className="atlas-plot-arrow" />
              </marker>
              <marker id="atlas-trace-arrow-active" markerWidth="6" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M 0 0 L 6 3.5 L 0 7" className="atlas-plot-arrow-active" />
              </marker>
            </defs>
            <path className="atlas-plot-side" d="M 245 63 H 525 V 49 H 570 M 570 252 H 585 V 315 H 550 M 245 315 H 317 V 344 H 405" />
            {[49, 315, 344].map((y, i) => (
              <rect key={y} className="atlas-plot-pin" x={[570, 546, 405][i]} y={y - 3} width="6" height="6" />
            ))}
            {routePaths.map((path, i) => (
              <path
                key={path}
                className="atlas-plot-route"
                data-traced={i < index}
                d={path}
                markerEnd={i < index ? "url(#atlas-trace-arrow-active)" : "url(#atlas-trace-arrow)"}
              />
            ))}
            {run > 0 && !reducedMotion && (
              <circle key={run} r="4" className="atlas-trace-pulse">
                <animateMotion path={routePaths[pulse]} dur="0.65s" fill="freeze" />
                <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.75;1" dur="0.65s" fill="freeze" />
              </circle>
            )}
          </svg>
          <span className="atlas-plot-axis" aria-hidden="true">GET /api/orders</span>
          {steps.map(({ label, layer, icon: Icon, x, y }, i) => (
            <button
              type="button"
              key={label}
              className="atlas-trace-node"
              style={{ left: x + '%', top: y + '%' }}
              aria-pressed={i === index}
              data-traced={i <= index}
              onClick={() => select(i)}
            >
              <span><Icon size={13} />{layer}</span>
              <strong>{label}</strong>
            </button>
          ))}
        </div>
      </div>
      <div className="atlas-trace-evidence">
        <div className="atlas-evidence-copy" aria-live="polite" aria-atomic="true">
          <div className="atlas-evidence-label"><FileCode2 size={14} /> {step.relation}</div>
          <code className="atlas-evidence-location">{step.path}:{step.line}</code>
          <p>{step.explanation}</p>
        </div>
        <div className="atlas-trace-controls" aria-label="Trace navigation" role="group">
          <button type="button" onClick={() => select(index - 1)} aria-label="Previous trace step"><ArrowLeft size={15} /></button>
          <span>{String(index + 1).padStart(2, '0')} / 05</span>
          <button type="button" onClick={() => select(index + 1)} aria-label="Next trace step"><ArrowRight size={15} /></button>
        </div>
      </div>
      <div className="atlas-trace-source" aria-hidden="true"><span>{step.line}</span><code>{step.source}</code></div>
    </section>
  );
}
