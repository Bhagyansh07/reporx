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
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" className="atlas-brand-tile" />
        <path d="M7 9h8l10 10M7 23h8l10-10" className="atlas-brand-line" />
        <path d="M7 19h2v8H7zM23 9h2v8h-2z" className="atlas-brand-line" />
        <rect x="13.5" y="13.5" width="5" height="5" className="atlas-brand-point" />
      </svg>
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
