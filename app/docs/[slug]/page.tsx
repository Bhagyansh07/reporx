import { notFound } from 'next/navigation';
import { DocArticleView } from '../../../components/docs/DocArticleView';
import { ALL_DOCS, getDocBySlug } from '../../../lib/docs';

export function generateStaticParams() {
  return ALL_DOCS.map((doc) => ({ slug: doc.slug }));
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
