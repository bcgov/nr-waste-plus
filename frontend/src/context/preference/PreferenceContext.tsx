import { createContext, type ReactNode } from 'react';

import type { UserPreference } from '@/types/preference.types';

/**
 * The context value for user preferences.
 *
 * @property {UserPreference} userPreference - The current user preferences object.
 * @property {(preference: Partial<UserPreference>) => void} updatePreferences - Function to update user preferences. Accepts a partial UserPreference object.
 * @property {boolean} isLoaded - True once a saved record has been loaded successfully. Stays true if a later refetch fails. False while the first load is pending or has failed.
 */
export type PreferenceContextType = {
  /** The current user preferences object. */
  userPreference: UserPreference;
  /**
   * Function to update user preferences. Accepts a partial UserPreference object.
   * @param preference Partial user preference object to update.
   */
  updatePreferences: (preference: Partial<UserPreference>) => void;
  /**
   * True once a saved record has been loaded successfully. Stays true if a later refetch fails,
   * so callers can avoid saving a partial record over the stored one before the first load.
   */
  isLoaded: boolean;
};

export type PreferenceProviderProps = {
  children: ReactNode;
};

export const PreferenceContext = createContext<PreferenceContextType | undefined>(undefined);
