'use client';

import { Moon, Sun } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

type Theme = 'light' | 'dark';

const storageKey = 'reporx.theme';
const ThemeContext = createContext<{
  preference: Theme | null;
  setTheme: (theme: Theme) => void;
}>({ preference: null, setTheme: () => {} });

export function ThemeScript() {
  const script = `try {
    const theme = localStorage.getItem('${storageKey}');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch {}`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Theme | null>(null);

  useEffect(() => {
    const theme = document.documentElement.dataset.theme;
    if (theme === 'light' || theme === 'dark') setPreference(theme);
  }, []);

  function setTheme(theme: Theme) {
    document.documentElement.dataset.theme = theme;
    setPreference(theme);
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      // The switch still works for the current page when storage is unavailable.
    }
  }

  return <ThemeContext.Provider value={{ preference, setTheme }}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle({ defaultTheme = 'light' }: { defaultTheme?: Theme }) {
  const { preference, setTheme } = useContext(ThemeContext);
  const dark = (preference ?? defaultTheme) === 'dark';
  const Icon = dark ? Sun : Moon;

  return (
    <button
      type="button"
      className="atlas-theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}
