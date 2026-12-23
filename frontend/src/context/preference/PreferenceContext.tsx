import { createContext, type ReactNode } from 'react';

import type { UserPreference } from '@/types/preference.types';

/**
 * The context value for user preferences.
 *
 * @property {UserPreference} userPreference - The current user preferences object.
 * @property {(preference: Partial<UserPreference>) => void} updatePreferences - Function to update user preferences. Accepts a partial UserPreference object.
 * @property {boolean} isLoaded - True only when the saved preferences were fetched successfully. False while loading and after a failed fetch.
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
   * True only when the saved preferences were fetched successfully. False while loading and after a failed fetch,
   * so callers can avoid saving a partial record over the stored one.
   */
  isLoaded: boolean;
};

export type PreferenceProviderProps = {
  children: ReactNode;
};

export const PreferenceContext = createContext<PreferenceContextType | undefined>(undefined);
