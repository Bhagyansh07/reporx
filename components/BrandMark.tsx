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
  const isDark = tone === 'dark';
  const isLight = tone === 'light';

  const markBg = isDark
    ? '#1E241B'
    : isLight
      ? '#171A16'
      : 'var(--text-primary)';

  const nodeColor = isDark
    ? '#F1F2E9'
    : isLight
      ? '#F5F4EE'
      : 'var(--bg-page)';

  const accentColor = isDark ? '#C6E96A' : isLight ? '#B6D957' : 'var(--accent)';

  const inner = (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="relative flex shrink-0 items-center justify-center rounded-[7px]"
        style={{
          width: size,
          height: size,
          backgroundColor: markBg,
          border: '1px solid var(--border-strong)',
        }}
        aria-hidden="true"
      >
        <svg
          width={Math.round(size * 0.68)}
          height={Math.round(size * 0.68)}
          viewBox="0 0 24 24"
          fill="none"
        >
          <path
            d="M6.5 7H12V12H17.5M6.5 17H12V12"
            stroke={nodeColor}
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="3.5" y="4.5" width="4.5" height="4.5" rx="1.2" fill={nodeColor} />
          <rect x="3.5" y="15" width="4.5" height="4.5" rx="1.2" fill="#8DB79A" />
          <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1.2" fill={accentColor} />
          <rect x="16" y="9.75" width="4.5" height="4.5" rx="1.2" fill={nodeColor} />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className="text-[15.5px] font-semibold tracking-[-0.025em]"
            style={{
              color: isDark ? '#F1F2E9' : isLight ? '#171A16' : 'var(--text-primary)',
            }}
          >
            RepoRx
          </span>
          {subtitle && (
            <span
              className="mt-1 font-mono text-[10.5px] font-normal"
              style={{
                color: isDark ? '#7B8374' : isLight ? '#62685E' : 'var(--text-muted)',
              }}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );

  if (!href) return inner;
  return (
    <Link href={href} className="inline-flex items-center focus-visible:outline-none">
      {inner}
    </Link>
  );
}
