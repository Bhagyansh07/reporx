import type { FlowEdge, FlowNode, Spec } from './types';

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export interface AnalyzeResult {
  spec: Spec;
  graph: { nodes: FlowNode[]; edges: FlowEdge[] };
  mode: 'live' | 'demo';
}

export async function analyze(prompt: string): Promise<AnalyzeResult> {
  try {
    const res = await fetch(`${BASE}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    if (!res.ok) throw new Error('backend unavailable');
    const data = await res.json();
    return { ...data, mode: 'live' };
  } catch {
    const { initialRun } = await import('./mock');
    return initialRun(prompt);
  }
}
