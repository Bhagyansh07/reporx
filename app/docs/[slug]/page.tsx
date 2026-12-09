import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocArticleView } from '../../../components/docs/DocArticleView';
import { ALL_DOCS, getDocBySlug } from '../../../lib/docs';

export function generateStaticParams() {
  return ALL_DOCS.map((doc) => ({ slug: doc.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = getDocBySlug(slug);
  if (!article) {
    return {
      title: 'Documentation — RepoRx',
      description: 'RepoRx engineering intelligence and API documentation.',
    };
  }
  return {
    title: `${article.title} — RepoRx Docs`,
    description: article.summary,
    alternates: {
      canonical: `/docs/${article.slug}/`,
    },
    openGraph: {
      title: `${article.title} — RepoRx Docs`,
      description: article.summary,
      type: 'article',
    },
  };
}

export default async function DocArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getDocBySlug(slug);
  if (!article) {
    notFound();
  }
  return <DocArticleView article={article} />;
}
