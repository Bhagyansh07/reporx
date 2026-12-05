import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RepoRx',
  description:
    'Mission-control console for AI build runs: spec, agents, proof gates and a replayable hash-chained audit log.',
};

export const viewport = {
  themeColor: '#0a0a0b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
