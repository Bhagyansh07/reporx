import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        page: 'var(--bg-page)',
        surface: 'var(--surface-main)',
        elevated: 'var(--surface-elevated)',
        secondary: 'var(--surface-secondary)',
        line: 'var(--border)',
        'line-strong': 'var(--border-strong)',
        ink: 'var(--text-primary)',
        'ink-secondary': 'var(--text-secondary)',
        muted: 'var(--text-muted)',
        citron: 'var(--accent)',
        'citron-hover': 'var(--accent-hover)',
        'citron-ink': 'var(--accent-text)',
        good: 'var(--good)',
        warn: 'var(--warn)',
        bad: 'var(--bad)',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Geist', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'IBM Plex Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        control: '6px',
        input: '8px',
        panel: '10px',
        stage: '14px',
      },
    },
  },
  plugins: [],
};

export default config;
