import { DOCS_API_AND_OPS } from './content-api-ops';
import { DOCS_GUIDES } from './content-guides';
import type { DocArticle, DocCategory } from './types';

export const DOC_CATEGORIES: DocCategory[] = [
  'Getting Started',
  'Core Concepts',
  'Product Guides',
  'Integrations',
  'API Reference',
  'Operations',
];

export const ALL_DOCS: DocArticle[] = [...DOCS_GUIDES, ...DOCS_API_AND_OPS];

export function getDocBySlug(slug: string): DocArticle | undefined {
  return ALL_DOCS.find((doc) => doc.slug === slug);
}

export function getDocsByCategory(): Array<{ category: DocCategory; articles: DocArticle[] }> {
  return DOC_CATEGORIES.map((category) => ({
    category,
    articles: ALL_DOCS.filter((doc) => doc.category === category),
  }));
}

export function getAdjacentDocs(slug: string): {
  prev: DocArticle | null;
  next: DocArticle | null;
} {
  const idx = ALL_DOCS.findIndex((d) => d.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? ALL_DOCS[idx - 1] : null,
    next: idx < ALL_DOCS.length - 1 ? ALL_DOCS[idx + 1] : null,
  };
}
