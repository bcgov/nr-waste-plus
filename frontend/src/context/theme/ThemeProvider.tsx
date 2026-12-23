import { Theme } from '@carbon/react';
import { useState, useEffect, useLayoutEffect, useRef, type ReactNode, useMemo } from 'react';

import { useAnnouncer } from '@/context/announcer/useAnnouncer';
import { usePreference } from '@/context/preference/usePreference';
import { type CarbonTheme } from '@/types/preference.types';

import { ThemeContext } from './ThemeContext';

/**
 * Synchronizes the active Carbon theme with persisted user preferences.
 *
 * @param props The provider props.
 * @param props.children The subtree that should inherit the active theme.
 * @returns The theme context provider and Carbon theme wrapper.
 */
export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const preferences = usePreference();
  const { updatePreferences, userPreference, isLoaded } = preferences;
  const { announce } = useAnnouncer();
  const [theme, setTheme] = useState<CarbonTheme | undefined>(undefined);
  const userOverrideRef = useRef(false);

  // PreferenceProvider exposes the default theme ('g10') until the user's saved
  // preferences have loaded. Adopting before `isLoaded` permanently latches the
  // default and discards the persisted theme on every reload. Reset the override
  // flag while a new user's preferences are loading so an account switch also
  // adopts the right theme. A loaded record may omit `theme` (e.g. it only holds
  // table settings), so fall back to 'g10' rather than adopting `undefined`.
  useEffect(() => {
    if (!isLoaded) {
      userOverrideRef.current = false;
      return;
    }
    if (!userOverrideRef.current) {
      setTheme(userPreference.theme ?? 'g10');
    }
  }, [isLoaded, userPreference.theme]);

  // Gate on `isLoaded` first rather than letting `theme` win: on an account switch the
  // preference query moves to the new user's key, so `isLoaded` drops to false while
  // `theme` still holds the previous user's value. Preferring the retained state here
  // would paint the old theme until the new record resolves.
  const activeTheme: CarbonTheme = isLoaded ? (theme ?? userPreference.theme ?? 'g10') : 'g10';

  useLayoutEffect(() => {
    document.documentElement.dataset.carbonTheme = activeTheme;
  }, [activeTheme]);

  const contextValue = useMemo(() => {
    const setUserTheme = (nextTheme: CarbonTheme) => {
      // Same gate as toggleTheme. Adopting an override while a record is not loaded
      // would leave it invisible on screen but latched in userOverrideRef, so the
      // incoming account's persisted theme gets discarded once its load resolves.
      if (!isLoaded) {
        return;
      }
      userOverrideRef.current = true;
      setTheme(nextTheme);
    };

    const toggleTheme = () => {
      // Saving before the record loads would PUT a theme-only object and erase
      // the stored district/table settings. Ignore the toggle until the load succeeds.
      if (!isLoaded) {
        return;
      }
      const nextTheme = activeTheme === 'g10' ? 'g100' : 'g10';
      setUserTheme(nextTheme);
      announce(nextTheme === 'g100' ? 'Dark mode enabled' : 'Light mode enabled');
      // Kick off the persistence synchronously so the preference response is
      // already in flight when the e2e test waits for it.
      updatePreferences({ theme: nextTheme });
    };

    return {
      theme: activeTheme,
      setTheme: setUserTheme,
      toggleTheme,
    };
  }, [activeTheme, isLoaded, updatePreferences, announce]);

  return (
    <ThemeContext.Provider value={contextValue}>
      <Theme theme={activeTheme}>{children}</Theme>
    </ThemeContext.Provider>
  );
};

export default ThemeProvider;
