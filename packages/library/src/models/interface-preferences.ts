import { createContext } from 'react';
import type { Locale } from '@filecab/contracts';
import type { Theme } from './theme';
import type { StripDismissal } from './strip-dismissal';

/** Stores only device interface choices, independently of account library data. */
export interface InterfacePreferences {
  locale?: Locale;
  theme?: Theme;
  /** The popup showed the first-run view. */
  welcomeShown?: boolean;
  /** The owner closed the signed-out strip of the popup. */
  stripDismissal?: StripDismissal;
  /** The IDs of the one-time hints that the owner closed. */
  dismissedHints?: string[];
}

/** Allows clients to supply their own durable preference storage and notifications. */
export interface PreferenceStorage {
  read: () => Promise<InterfacePreferences>;
  write: (patch: InterfacePreferences) => Promise<void>;
  subscribe: (changed: (value: InterfacePreferences) => void) => () => void;
}

/** Shares resolved preferences and update actions within one application shell. */
export interface InterfacePreferenceState {
  locale: Locale;
  theme: Theme;
  setLocale: (locale: Locale | string) => void;
  setTheme: (theme: Theme | string) => void;
  /** False until the saved preferences were read. */
  loaded: boolean;
  welcomeShown: boolean;
  stripDismissal: StripDismissal | null;
  markWelcomeShown: () => void;
  dismissStrip: (dismissal: StripDismissal) => void;
  /** Returns true when the owner closed the one-time hint with this ID. */
  isHintDismissed: (id: string) => boolean;
  /** Keeps the one-time hint with this ID closed. */
  dismissHint: (id: string) => void;
}

export const InterfacePreferencesContext = createContext<InterfacePreferenceState | null>(null);
