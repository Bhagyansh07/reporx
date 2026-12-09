'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Braces,
  Database,
  Globe,
  Layers,
  Server,
  ShieldCheck,
  Terminal,
  Webhook,
} from 'lucide-react';

interface HeroNode {
  id: string;
  label: string;
  kind: string;
  layer: 'frontend' | 'api' | 'backend' | 'data' | 'external';
  file: string;
  line: number;
  x: number; // percentage
  y: number; // percentage
  confidence: string;
  connections: string[];
  snippet: string[];
}

const NODES: HeroNode[] = [
  {
    id: 'ui-checkout',
    label: 'CheckoutFlow.tsx',
    kind: 'UI Component',
    layer: 'frontend',
    file: 'web/components/CheckoutFlow.tsx',
    line: 42,
    x: 11,
    y: 26,
    confidence: 'AST + Import',
    connections: ['api-orders'],
    snippet: [
      'const submitOrder = async (cart: CartItem[]) => {',
      '  const res = await api.post("/api/v1/orders", { items: cart });',
      '  return res.checkoutSessionUrl;',
      '};',
    ],
  },
  {
    id: 'ui-dashboard',
    label: 'useOrdersQuery.ts',
    kind: 'State Hook',
    layer: 'frontend',
    file: 'web/hooks/useOrdersQuery.ts',
    line: 14,
    x: 11,
    y: 68,
    confidence: 'Regex Hook',
    connections: ['api-orders'],
    snippet: [
      'export function useOrdersQuery(tenantId: string) {',
      '  return useQuery(["orders", tenantId], () => fetchOrders());',
      '}',
    ],
  },
  {
    id: 'api-orders',
    label: 'POST /api/v1/orders',
    kind: 'Route Handler',
    layer: 'api',
    file: 'backend/routes/orders.py',
    line: 29,
    x: 37,
    y: 44,
    confidence: 'FastAPI AST',
    connections: ['svc-billing', 'db-orders'],
    snippet: [
      '@router.post("/api/v1/orders", status_code=201)',
      'async def create_order(payload: OrderCreate, user=Depends(auth)):',
      '    return await order_service.place_order(user.tenant_id, payload)',
    ],
  },
  {
    id: 'svc-billing',
    label: 'OrderService.place_order',
    kind: 'Backend Service',
    layer: 'backend',
    file: 'backend/services/order_service.py',
    line: 64,
    x: 64,
    y: 25,
    confidence: 'Python AST',
    connections: ['db-orders', 'ext-stripe'],
    snippet: [
      'async def place_order(self, tenant_id: UUID, payload: OrderCreate):',
      '    intent = await stripe_gateway.create_intent(payload.total_cents)',
      '    return await self.repo.insert_order(tenant_id, intent.id)',
    ],
  },
  {
    id: 'db-orders',
    label: 'OrderModel (PostgreSQL)',
    kind: 'Data Model',
    layer: 'data',
    file: 'backend/models/order.py',
    line: 18,
    x: 64,
    y: 72,
    confidence: 'SQLAlchemy',
    connections: [],
    snippet: [
      'class Order(Base):',
      '    __tablename__ = "orders"',
      '    id: Mapped[UUID] = mapped_column(primary_key=True)',
      '    tenant_id: Mapped[UUID] = mapped_column(index=True)',
    ],
  },
  {
    id: 'ext-stripe',
    label: 'Stripe Checkout API',
    kind: 'External Service',
    layer: 'external',
    file: 'backend/integrations/stripe.py',
    line: 11,
    x: 89,
    y: 44,
    confidence: 'Outbound SDK',
    connections: [],
    snippet: [
      'async def create_intent(amount_cents: int) -> PaymentIntent:',
      '    return await stripe.PaymentIntent.create_async(amount=amount_cents)',
    ],
  },
];

const EDGES = [
  { id: 'e1', from: 'ui-checkout', to: 'api-orders', label: 'POST /orders' },
  { id: 'e2', from: 'ui-dashboard', to: 'api-orders', label: 'GET /orders' },
  { id: 'e3', from: 'api-orders', to: 'svc-billing', label: 'calls' },
  { id: 'e4', from: 'api-orders', to: 'db-orders', label: 'reads' },
  { id: 'e5', from: 'svc-billing', to: 'db-orders', label: 'writes' },
  { id: 'e6', from: 'svc-billing', to: 'ext-stripe', label: 'webhook/SDK' },
];

const LAYER_STYLES: Record<
  HeroNode['layer'],
  { color: string; bg: string; border: string; icon: typeof Layers }
> = {
  frontend: {
    color: 'var(--accent-mint)',
    bg: 'rgba(117, 230, 193, 0.10)',
    border: 'rgba(117, 230, 193, 0.28)',
    icon: Globe,
  },
  api: {
    color: 'var(--accent-blue)',
    bg: 'rgba(124, 168, 255, 0.10)',
    border: 'rgba(124, 168, 255, 0.28)',
    icon: Server,
  },
  backend: {
    color: 'var(--accent-violet)',
    bg: 'rgba(182, 156, 255, 0.10)',
    border: 'rgba(182, 156, 255, 0.28)',
    icon: Braces,
  },
  data: {
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.10)',
    border: 'rgba(245, 158, 11, 0.28)',
    icon: Database,
  },
  external: {
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.10)',
    border: 'rgba(56, 189, 248, 0.28)',
    icon: Webhook,
  },
};

export function HeroCanvas() {
  const [selectedId, setSelectedId] = useState<string>('svc-billing');
  const selected = NODES.find((n) => n.id === selectedId) ?? NODES[0];

  const isHighlightedEdge = (from: string, to: string) =>
    from === selected.id || to === selected.id;

  return (
    <div className="relative overflow-hidden rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-secondary)] shadow-[var(--shadow-float)]">
      {/* Top workspace chrome */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/75 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          </div>
          <span className="h-3.5 w-[1px] bg-[var(--border-subtle)]" />
          <span className="font-mono text-[11px] font-medium text-[var(--text-secondary)]">
            system-map / commerce-core
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--accent-mint)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-mint)]" />
            6 nodes traced
          </span>
          <span className="hidden rounded-full border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)] sm:inline-flex">
            click any node
          </span>
        </div>
      </div>

      {/* Main split: Graph Canvas + Floating Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_0.95fr]">
        {/* Interactive Graph Canvas */}
        <div className="reporx-bg-grid relative min-h-[340px] overflow-hidden bg-[var(--bg-primary)]/90 p-4 sm:min-h-[390px]">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 45% 42%, rgba(117,230,193,0.07), transparent 55%)',
            }}
          />

          {/* SVG Curved Edges */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {EDGES.map((edge) => {
              const src = NODES.find((n) => n.id === edge.from);
              const dst = NODES.find((n) => n.id === edge.to);
              if (!src || !dst) return null;
              const active = isHighlightedEdge(edge.from, edge.to);
              const dx = (dst.x - src.x) * 0.55;
              const path = `M ${src.x} ${src.y} C ${src.x + dx} ${src.y}, ${dst.x - dx} ${dst.y}, ${dst.x} ${dst.y}`;

              return (
                <g key={edge.id}>
                  <path
                    d={path}
                    fill="none"
                    stroke={active ? 'var(--accent-mint)' : 'rgba(163, 174, 192, 0.24)'}
                    strokeWidth={active ? 0.55 : 0.34}
                    strokeDasharray={active ? '1.8 1.2' : undefined}
                  />
                  {active && (
                    <circle r="0.95" fill="var(--accent-mint)">
                      <animateMotion dur="2.2s" repeatCount="indefinite" path={path} />
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Positioned Nodes */}
          {NODES.map((node) => {
            const style = LAYER_STYLES[node.layer];
            const Icon = style.icon;
            const isSelected = node.id === selected.id;
            const isConnected =
              isSelected ||
              EDGES.some(
                (e) =>
                  (e.from === selected.id && e.to === node.id) ||
                  (e.to === selected.id && e.from === node.id),
              );

            return (
              <motion.button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                style={{
                  left: `${node.x}%`,
                  top: `${node.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute z-10 w-[142px] sm:w-[158px] -translate-x-1/2 -translate-y-1/2 rounded-[10px] border p-2.5 text-left transition-all ${
                  isSelected
                    ? 'border-[var(--accent-mint)] bg-[var(--surface-elevated)] shadow-[0_0_0_1px_var(--accent-mint),0_14px_30px_rgba(0,0,0,0.45)]'
                    : isConnected
                      ? 'border-[var(--border-strong)] bg-[var(--bg-secondary)]/95'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider"
                    style={{ background: style.bg, color: style.color }}
                  >
                    <Icon className="h-2.5 w-2.5" strokeWidth={2} />
                    {node.layer}
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: style.color }} />
                </div>
                <div className="mt-1.5 truncate font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                  {node.label}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                  {node.kind}
                </div>
              </motion.button>
            );
          })}

          {/* Miniature Minimap in corner */}
          <div
            className="pointer-events-none absolute bottom-3 right-3 hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/90 p-2 backdrop-blur-md sm:block"
            aria-hidden="true"
          >
            <div className="mb-1 flex items-center justify-between gap-3 font-mono text-[9px] text-[var(--text-muted)]">
              <span>MINIMAP</span>
              <span>100%</span>
            </div>
            <div className="relative h-10 w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
              {NODES.map((n) => (
                <span
                  key={n.id}
                  style={{ left: `${n.x}%`, top: `${n.y}%` }}
                  className={`absolute h-1.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] ${
                    n.id === selected.id ? 'bg-[var(--accent-mint)]' : 'bg-white/25'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Floating Code & Metadata Inspector Panel */}
        <div className="flex flex-col justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 lg:border-l lg:border-t-0">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--accent-mint)]">
                <Terminal className="h-3.5 w-3.5" />
                Node Inspector
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                {selected.confidence}
              </span>
            </div>

            <div className="mt-3">
              <h3 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                {selected.label}
              </h3>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                {selected.file}:{selected.line}
              </p>
            </div>

            <div className="mt-3.5 overflow-hidden rounded-[9px] border border-[var(--border-subtle)] bg-[#0b111d] p-3">
              <pre className="m-0 overflow-x-auto font-mono text-[11px] leading-[1.6] text-slate-200">
                {selected.snippet.map((line, i) => (
                  <div key={line} className="flex gap-3">
                    <span className="select-none text-slate-500">{selected.line + i}</span>
                    <span>{line}</span>
                  </div>
                ))}
              </pre>
            </div>
          </div>

          <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-[11.5px]">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-mint)]" />
                Relationship trace
              </span>
              <span className="font-mono text-[var(--text-primary)]">
                {EDGES.filter((e) => e.from === selected.id || e.to === selected.id).length} links
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EDGES.filter((e) => e.from === selected.id || e.to === selected.id).map((edge) => {
                const peerId = edge.from === selected.id ? edge.to : edge.from;
                const peer = NODES.find((n) => n.id === peerId);
                return (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => peer && setSelectedId(peer.id)}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-glass)] px-2 py-1 font-mono text-[10.5px] text-[var(--text-secondary)] transition hover:border-[var(--accent-mint)] hover:text-[var(--text-primary)]"
                  >
                    {edge.from === selected.id ? '→' : '←'} {peer?.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
