export type NodeStatus = 'queued' | 'running' | 'passed' | 'failed' | 'blocked';

export interface FlowNode {
  id: string;
  label: string;
  status: NodeStatus;
  detail: string;
  kind: 'trigger' | 'analyze' | 'spec' | 'schema' | 'api' | 'ui' | 'build' | 'test' | 'preview';
  output?: string;
  ms?: number;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
}

export interface Spec {
  app: string;
  summary: string;
  screens: string[];
  entities: string[];
  apis: string[];
  risks: string[];
  readiness: number;
}
