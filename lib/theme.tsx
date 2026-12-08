'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export type SurfaceTheme = 'editorial' | 'workspace';

interface ThemeContextValue {
  surface: SurfaceTheme;
}

const ThemeContext = createContext<ThemeContextValue>({ surface: 'editorial' });

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeContext.Provider value={{ surface: 'editorial' }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
