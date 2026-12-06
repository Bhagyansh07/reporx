import type { Metadata } from 'next';
import { DM_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const sans = DM_Sans({
 subsets: ['latin'],
 variable: '--font-sans',
 display: 'swap',
});

const mono = IBM_Plex_Mono({
 subsets: ['latin'],
 weight: ['400', '500'],
 variable: '--font-mono',
 display: 'swap',
});

export const metadata: Metadata = {
 title: 'RepoRx',
 description:
 'Build software with proof. RepoRx turns a brief into a spec, runs the build pipeline, and records an auditable evidence trail.',
};

export const viewport = {
 themeColor: '#f7f6f3',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
 return (
 <html lang="en" className={`${sans.variable} ${mono.variable}`}>
 <body>{children}</body>
 </html>
 );
}
