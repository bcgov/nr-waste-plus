import { createContext } from 'react';

import type { CarbonTheme } from '@/types/preference.types';

/**
 * Shape of the theme context shared across the app.
 */
export type ThemeContextData = {
  theme: CarbonTheme;
  /** No-op until the stored preferences have loaded, so an override cannot latch ahead of them. */
  setTheme: (theme: CarbonTheme) => void;
  toggleTheme: () => void;
};

/**
 * React context storing the active Carbon theme and theme actions.
 */
export const ThemeContext = createContext<ThemeContextData | undefined>(undefined);
