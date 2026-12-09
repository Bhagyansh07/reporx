import Image from 'next/image';
import Link from 'next/link';

export function BrandMark({
  size = 28,
  showWordmark = true,
  subtitle,
  href = '/',
  tone = 'auto',
}: {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  href?: string | null;
  tone?: 'auto' | 'dark' | 'light';
}) {
  const inner = (
    <span className="atlas-brand" data-tone={tone}>
      <Image src="/icon.svg" width={size} height={size} alt="" />
      {showWordmark && (
        <span>
          <strong>RepoRx</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      )}
    </span>
  );

  return href ? <Link href={href} className="inline-flex items-center" aria-label="RepoRx home">{inner}</Link> : inner;
}
