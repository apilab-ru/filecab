import type { ReactNode } from 'react';
import type { PreferenceStorage } from '../../models/interface-preferences';
import type { Theme } from '../../models/theme';

/** Supplies platform storage and content for one shared interface preference state. */
export interface InterfacePreferencesProviderProps {
  storage: PreferenceStorage;
  /** Uses this theme instead of the theme setting, for example the theme of the active page. */
  theme?: Theme;
  children: ReactNode;
}
