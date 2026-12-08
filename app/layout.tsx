import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const sans = Geist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const mono = Geist_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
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
  themeColor: '#F5F4EE',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
