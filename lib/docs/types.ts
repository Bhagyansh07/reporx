export type DocCategory =
  | 'Getting Started'
  | 'Core Concepts'
  | 'Product Guides'
  | 'Integrations'
  | 'API Reference'
  | 'Operations';

export type DocBlock =
  | { type: 'h2'; id: string; text: string }
  | { type: 'h3'; id: string; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'code'; language: string; filename?: string; code: string }
  | { type: 'callout'; tone: 'note' | 'warn'; title: string; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface DocArticle {
  slug: string;
  category: DocCategory;
  title: string;
  summary: string;
  status?: 'Core' | 'Config-dependent' | 'API';
  blocks: DocBlock[];
}
