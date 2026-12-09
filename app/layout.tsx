import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ThemeProvider, ThemeScript } from '../lib/theme';
import './globals.css';
import './atlas.css';
import './atlas-workspace.css';

// Self-hosted so `next build` never depends on fonts.googleapis.com (CI was
// failing on transient Google Fonts outages). One variable file per family.
const sans = localFont({
  src: './fonts/Geist-Variable-latin.woff2',
  weight: '100 900',
  variable: '--font-sans',
  display: 'swap',
});

const mono = localFont({
  src: './fonts/GeistMono-Variable-latin.woff2',
  weight: '100 900',
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'RepoRx — Codebase Intelligence & Visual Architecture',
    template: '%s | RepoRx',
  },
  description:
    'Turn unfamiliar repositories into interactive software maps. Explore architecture, trace dependencies, uncover risks and understand how your application actually works.',
  icons: { icon: '/icon.svg' },
};

export const viewport = {
  themeColor: '#f5f4ee',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head><ThemeScript /></head>
      <body><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
